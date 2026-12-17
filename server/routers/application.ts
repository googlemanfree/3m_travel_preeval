/**
 * Routeur tRPC — Dossiers d'immigration & Paiement CinetPay
 */

import { getDb } from "../db";
import { applications, agencyDossiers, aiReportHistory, candidateFiles, candidates, evaluations, paymentAuditLogs, paymentReceiptApprovals, ambassadors } from "../../drizzle/schema";
import type { Application } from "../../drizzle/schema";
import { publicProcedure, router, protectedProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { and, eq, desc, inArray, or, like, ilike, isNull, sql } from "drizzle-orm";
import { sendClientDossierConfirmationEmail, sendAdminNewDossierAlertEmail, sendVerificationOtp, sendEvisaStatusUpdateEmail } from "../emailService";
import { sendEmail as sendGenericEmail } from "../_core/email";
import { generateEvaluationReportHTML } from "../evaluationService";
import { randomBytes, randomInt } from "node:crypto";
import { candidateProcedure } from "./candidate";
import { caseApplicants, caseStatusHistory, cases, clientNotifications, documentRequirements } from "../../drizzle/caseTrackingSchema";
import { dossierReferenceCandidates, normalizeDossierReference, parseAgencyDossierReference } from "../utils/dossierReference";
import { assertApplicationCanEnterStatus } from "../utils/applicationGates";
import { requireAdminSessionFromCookie, requireValidAdminSession } from "./adminAuth";
import { evaluationDisplayReference } from "../../shared/evaluationReference";
import { allocateDraftKey } from "../services/accountKeyAllocator";
import { clientKeyOf, createFixedWindowLimiter } from "../_core/publicRateLimit";

// Plafonds des codes de vérification d'e-mail d'un dossier : 6 essais et 3 renvois par dossier et par quart
// d'heure (durée de vie du code), 10 renvois par adresse cliente et par heure.
const otpVerifyLimiter = createFixedWindowLimiter({ limit: 6, windowMs: 15 * 60_000 });
const otpResendLimiter = createFixedWindowLimiter({ limit: 3, windowMs: 15 * 60_000 });
const otpResendClientLimiter = createFixedWindowLimiter({ limit: 10, windowMs: 60 * 60_000 });
import { sanitizeClientCommunicationHtml } from "../clientCommunication";
import { buildPaymentReceiptEmailHtml, buildPaymentReceiptPdf } from "../utils/paymentReceipt";
import { sendReceiptAndProtocol } from "../services/paymentPackage";
import { normalizeAfterOpeningPayment } from "../services/normalizeAfterOpeningPayment";
import { openingFeeFor } from "../services/openingFeeTariffs";
import { MAX_CLIENT_DOSSIERS, MAX_CLIENT_DOSSIERS_MESSAGE } from "../../shared/clientDossierLimits";
import { MAX_OPENING_FEE_XAF, MIN_OPENING_FEE_XAF, formatXaf, proposedOpeningFee } from "../../shared/openingFee";
import { storedUploadUrlSchema } from "../../shared/storedFileUrl";

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function initCinetPayTransaction(params: {
  transactionId: string;
  amount: number;
  currency: string;
  description: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  returnUrl: string;
  notifyUrl: string;
  siteId: string;
  apiKey: string;
}): Promise<{ paymentUrl: string }> {
  const payload = {
    apikey: params.apiKey,
    site_id: params.siteId,
    transaction_id: params.transactionId,
    amount: params.amount,
    currency: params.currency,
    alternative_currency: "",
    description: params.description,
    customer_id: params.customerEmail,
    customer_name: params.customerName,
    customer_surname: "",
    customer_email: params.customerEmail,
    customer_phone_number: params.customerPhone,
    customer_address: "Cameroun",
    customer_city: "Yaoundé",
    customer_country: "CM",
    customer_state: "CM",
    customer_zip_code: "00000",
    notify_url: params.notifyUrl,
    return_url: params.returnUrl,
    channels: "ALL",
    metadata: "",
    lang: "fr",
    invoice_data: {},
  };

  const response = await fetch("https://api-checkout.cinetpay.com/v2/payment", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await response.json() as { code: string; message: string; data?: { payment_url: string } };

  if (data.code !== "201") {
    throw new Error(`CinetPay error: ${data.message}`);
  }

  return { paymentUrl: data.data?.payment_url ?? "" };
}

// ─── Routeur ──────────────────────────────────────────────────────────────────

export const applicationRouter = router({

  /** Créer un dossier et initialiser le paiement CinetPay */
  createApplication: candidateProcedure
    .input(z.object({
      fullName: z.string().min(2).max(255),
      email: z.string().email().max(320),
      whatsappNumber: z.string().min(8).max(50),
      age: z.number().int().min(18).max(65).optional(),
      nationality: z.string().max(100).optional(),
      academicLevel: z.string().max(100).optional(),
      experienceYears: z.number().int().min(0).max(50).optional(),
      languageSkills: z.string().max(255).optional(),
      jobSector: z.string().max(100).optional(),
      destination: z.enum(["canada", "luxembourg", "pologne", "europe", "golfe", "oceanie", "caucase", "autre"]),
      formulaChosen: z.enum(["integral", "echelonne", "garanti"]).default("integral"),
      candidateId: z.number().int().optional(),
      // Documents uploadés (`/manus-storage/…` ou https absolu historique)
      passportUrl: storedUploadUrlSchema.optional(),
      cvUrl: storedUploadUrlSchema.optional(),
      diplomaUrl: storedUploadUrlSchema.optional(),
      // Scoring automatique
      scoringTotal: z.number().int().min(0).max(100).optional(),
      scoringDetails: z.string().max(5000).optional(),
      scoringBadge: z.enum(["eligible", "admissible", "faible"]).optional(),
      // Informations complémentaires
      procedureId: z.string().max(100).optional(),
      procedureTitle: z.string().max(255).optional(),
      // État civil complet
      dateOfBirth: z.string().max(20).optional(),
      placeOfBirth: z.string().max(150).optional(),
      gender: z.enum(["homme", "femme", "autre"]).optional(),
      maritalStatus: z.enum(["celibataire", "marie", "divorce", "veuf", "union_libre"]).optional(),
      currentAddress: z.string().max(500).optional(),
      currentCity: z.string().max(100).optional(),
      currentCountry: z.string().max(100).optional(),
      // Études & Diplômes
      diplomaTitle: z.string().max(255).optional(),
      diplomaInstitution: z.string().max(255).optional(),
      diplomaYear: z.number().int().optional(),
      fieldOfStudy: z.string().max(150).optional(),
      // Situation professionnelle
      currentEmployer: z.string().max(255).optional(),
      currentJobTitle: z.string().max(150).optional(),
      monthlyIncome: z.number().int().optional(),
      bankBalance: z.number().int().optional(),
      // Ressources financières
      hasSponsorship: z.boolean().optional(),
      sponsorName: z.string().max(255).optional(),
      sponsorRelation: z.string().max(100).optional(),
      // Situation familiale
      numberOfChildren: z.number().int().min(0).optional(),
      spouseFullName: z.string().max(255).optional(),
      spouseNationality: z.string().max(100).optional(),
      familyMemberInDestination: z.boolean().optional(),
      familyMemberRelation: z.string().max(100).optional(),
      familyMemberStatus: z.string().max(100).optional(),
      // Type de visa
      visaType: z.string().max(50).optional(),
      // Code de parrainage ambassadeur, si le candidat est arrivé via un lien de parrainage
      referredByCode: z.string().trim().toUpperCase().max(16).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });
      if (input.email.trim().toLowerCase() !== ctx.candidate.email.trim().toLowerCase()) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Le dossier doit être créé avec l’adresse e-mail de votre compte." });
      }

      // Plafond opérationnel : jusqu’à 5 procédures actives par compte (chacune avec activation + numéro).
      const openDossiers = await db
        .select({ id: applications.id })
        .from(applications)
        .where(and(eq(applications.candidateId, ctx.candidate.id), isNull(applications.deletedAt)));
      if (openDossiers.length >= MAX_CLIENT_DOSSIERS) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: MAX_CLIENT_DOSSIERS_MESSAGE });
      }

      const siteId = process.env.CINETPAY_SITE_ID ?? "";
      const apiKey = process.env.CINETPAY_API_KEY ?? "";
      const baseUrl = process.env.APP_BASE_URL ?? "https://www.3mtravelagency.com";

      // La demande reçoit une référence interne. Le numéro de dossier client est attribué uniquement après validation humaine du bilan.
      // Avant paiement, la clé est celle du COMPTE (« COMPTE-00012 ») : plus aucun identifiant « EVAL-… ».
      const dossierNumber = await allocateDraftKey(db, ctx.candidate.id);

      const transactionId = `${dossierNumber.replace(/-/g, "")}${Date.now()}`.slice(0, 50);
      const openingFee = await openingFeeFor(db, input.visaType, input.destination);

      // Générer un OTP à 6 chiffres pour la vérification email
      const emailOtp = randomInt(100000, 1000000).toString();
      const emailOtpExpiresAt = new Date(Date.now() + 15 * 60 * 1000); // Expire dans 15 minutes

      // Le candidat a pu soumettre une evaluation gratuite avant de creer un
      // compte (server/routers/evaluationAI.ts, submitEvaluation) : cela cree
      // une ligne "applications" anonyme (candidateId null) avec son propre
      // numero de dossier. Une fois le compte cree et le vrai dossier ouvert
      // ici, ce pre-dossier anonyme et jamais paye n'a plus lieu d'exister et
      // sature l'affichage cote admin (deux numeros pour la meme personne).
      // On l'archive automatiquement dans la corbeille reversible existante
      // (deletedAt/deletedBy/deletionReason, cf. admin.archiveDuplicateRecord)
      // plutot que de le supprimer physiquement, et sans jamais toucher a une
      // ligne deja rattachee a un compte ou ayant un paiement enregistre.
      await db.update(applications).set({
        deletedAt: new Date(),
        deletedBy: "system-auto",
        deletionReason: `Pré-dossier anonyme et non payé, remplacé automatiquement par le dossier ${dossierNumber} lors de la création du compte.`,
      }).where(and(
        sql`LOWER(${applications.email}) = LOWER(${input.email.trim()})`,
        isNull(applications.candidateId),
        eq(applications.paymentStatus, "PENDING"),
        isNull(applications.deletedAt),
      ));

      // Un code de parrainage n'est enregistré que s'il correspond à un ambassadeur réel et actif.
      let verifiedReferredByCode: string | null = null;
      if (input.referredByCode) {
        const ambassadorMatch = await db.select({ id: ambassadors.id })
          .from(ambassadors)
          .where(and(eq(ambassadors.referralCode, input.referredByCode), eq(ambassadors.status, "active")))
          .limit(1);
        if (ambassadorMatch[0]) verifiedReferredByCode = input.referredByCode;
      }

      // Si le formulaire n’a pas joint de CV, reprendre celui de la dernière évaluation.
      let resolvedCvUrl = input.cvUrl ?? null;
      if (!resolvedCvUrl) {
        try {
          const [evalCv] = await db
            .select({ cvFileUrl: evaluations.cvFileUrl })
            .from(evaluations)
            .where(sql`LOWER(${evaluations.email}) = LOWER(${input.email.trim()})`)
            .orderBy(desc(evaluations.createdAt))
            .limit(1);
          if (evalCv?.cvFileUrl?.trim()) resolvedCvUrl = evalCv.cvFileUrl.trim();
        } catch (err) {
          console.error("[createApplication] Lecture CV évaluation ignorée:", err);
        }
      }

      const [insertResult] = await db.insert(applications).values({
        dossierNumber,
        candidateId: ctx.candidate.id,
        referredByCode: verifiedReferredByCode,
        fullName: input.fullName,
        email: input.email,
        whatsappNumber: input.whatsappNumber,
        age: input.age ?? null,
        nationality: input.nationality ?? null,
        academicLevel: input.academicLevel ?? null,
        experienceYears: input.experienceYears ?? null,
        languageSkills: input.languageSkills ?? null,
        jobSector: input.jobSector ?? null,
        destination: input.destination,
        formulaChosen: input.formulaChosen,
        paymentStatus: "PENDING",
        paymentTransactionId: transactionId,
        // Frais d'ouverture proposés pour CE pays et CETTE procédure (grille de l'agence, sinon montant par défaut).
        paymentAmount: openingFee,
        paymentCurrency: "XAF",
        dossierStatus: "nouveau",
        // Documents uploadés
        passportUrl: input.passportUrl ?? null,
        cvUrl: resolvedCvUrl,
        diplomaUrl: input.diplomaUrl ?? null,
        // Scoring
        scoringTotal: input.scoringTotal ?? null,
        scoringDetails: input.scoringDetails ?? null,
        scoringBadge: input.scoringBadge ?? null,
        // Vérification email
        emailVerified: false,
        emailOtp,
        emailOtpExpiresAt,
        // État civil complet
        dateOfBirth: input.dateOfBirth ?? null,
        placeOfBirth: input.placeOfBirth ?? null,
        gender: input.gender ?? null,
        maritalStatus: input.maritalStatus ?? null,
        currentAddress: input.currentAddress ?? null,
        currentCity: input.currentCity ?? null,
        currentCountry: input.currentCountry ?? null,
        // Études & Diplômes
        diplomaTitle: input.diplomaTitle ?? null,
        diplomaInstitution: input.diplomaInstitution ?? null,
        diplomaYear: input.diplomaYear ?? null,
        fieldOfStudy: input.fieldOfStudy ?? null,
        // Situation professionnelle
        currentEmployer: input.currentEmployer ?? null,
        currentJobTitle: input.currentJobTitle ?? null,
        monthlyIncome: input.monthlyIncome ?? null,
        bankBalance: input.bankBalance ?? null,
        // Ressources financières
        hasSponsorship: input.hasSponsorship ?? false,
        sponsorName: input.sponsorName ?? null,
        sponsorRelation: input.sponsorRelation ?? null,
        // Situation familiale
        numberOfChildren: input.numberOfChildren ?? 0,
        spouseFullName: input.spouseFullName ?? null,
        spouseNationality: input.spouseNationality ?? null,
        familyMemberInDestination: input.familyMemberInDestination ?? false,
        familyMemberRelation: input.familyMemberRelation ?? null,
        familyMemberStatus: input.familyMemberStatus ?? null,
        // Type de visa
        visaType: input.visaType ?? null,
      });

      // Envoyer l'OTP au candidat
      Promise.resolve().then(() => sendVerificationOtp(input.email, input.fullName, emailOtp))
        .catch(err => console.error("[Email] OTP send error:", err));

      // Envoyer l'email de confirmation au candidat
      Promise.resolve().then(() => sendClientDossierConfirmationEmail(
        input.email,
        input.fullName,
        dossierNumber,
        input.destination,
        openingFee, // montant proposé ; le montant du dossier est confirmé par écrit avant paiement
        "XAF"
      )).catch(err => console.error("[Email] Dossier confirmation error:", err));

      // Envoyer l'alerte admin
      Promise.resolve().then(() => sendAdminNewDossierAlertEmail(
        dossierNumber,
        input.fullName,
        input.destination,
        openingFee,
        "XAF"
      )).catch(err => console.error("[Email] Admin alert error:", err));

      // Récupérer l'ID de l'application insérée
      const [newApp] = await db
        .select({ id: applications.id })
        .from(applications)
        .where(eq(applications.dossierNumber, dossierNumber))
        .limit(1);

      if (newApp) {
        const [linkedAgencyDossier] = await db.select({ id: agencyDossiers.id }).from(agencyDossiers)
          .where(ilike(agencyDossiers.email, input.email.trim()))
          .orderBy(desc(agencyDossiers.createdAt))
          .limit(1);
        const [existingAgencyCase] = linkedAgencyDossier
          ? await db.select({ id: cases.id }).from(cases).where(eq(cases.legacyAgencyDossierId, linkedAgencyDossier.id)).limit(1)
          : [];
        let caseId: number;
        if (existingAgencyCase) {
          await db.update(cases).set({
            candidateId: ctx.candidate.id,
            legacyApplicationId: newApp.id,
            sourceChannel: "online",
            countryTarget: input.destination,
            caseType: input.formulaChosen,
            visaType: input.visaType ?? null,
          }).where(eq(cases.id, existingAgencyCase.id));
          caseId = existingAgencyCase.id;
        } else {
          const [caseInsert] = await db.insert(cases).values({
            caseNumber: dossierNumber,
            candidateId: ctx.candidate.id,
            legacyApplicationId: newApp.id,
            legacyAgencyDossierId: linkedAgencyDossier?.id ?? null,
            sourceChannel: "online",
            countryTarget: input.destination,
            caseType: input.formulaChosen,
            visaType: input.visaType ?? null,
            currentStatus: "nouveau",
            openedAt: new Date(),
          });
          caseId = Number(caseInsert.insertId);
        }
        await Promise.all([
          db.insert(caseApplicants).values({ caseId, relationshipType: "principal", fullName: input.fullName, nationality: input.nationality ?? null }),
          db.insert(caseStatusHistory).values({ caseId, newStatus: "nouveau", changedByRole: "candidate", changedById: ctx.candidate.id, comment: "Dossier créé depuis l’espace candidat." }),
          db.insert(clientNotifications).values({ candidateId: ctx.candidate.id, caseId, type: "case_created", title: "Votre dossier est ouvert", body: `Votre dossier ${dossierNumber} a été créé. La vérification de votre e-mail est la prochaine étape.`, actionUrl: "/mon-espace?section=dossier" }),
        ]);
      }

      // Ce nouveau dossier devient immédiatement le dossier de traitement actif (sync admin).
      await db
        .update(candidates)
        .set({ activeDossierNumber: dossierNumber, activeDossierSetAt: new Date() })
        .where(eq(candidates.id, ctx.candidate.id));

      // CV d’évaluation → documents compte / dossier agence (si absent).
      try {
        const { syncEvaluationCvToCandidate } = await import("../services/syncEvaluationCvToCandidate");
        const [linkedAgency] = await db
          .select({ id: agencyDossiers.id })
          .from(agencyDossiers)
          .where(ilike(agencyDossiers.email, input.email.trim()))
          .orderBy(desc(agencyDossiers.createdAt))
          .limit(1);
        await syncEvaluationCvToCandidate(db, {
          email: input.email,
          candidateId: ctx.candidate.id,
          agencyDossierId: linkedAgency?.id ?? null,
        });
      } catch (err) {
        console.error("[createApplication] Sync CV évaluation non effectué:", err);
      }

      return {
        applicationId: newApp?.id ?? 0,
        dossierNumber,
        transactionId,
        requiresEmailVerification: true,
        paymentUrl: null, // Sera généré après vérification OTP
        message: "Dossier créé — vérification email requise avant paiement",
        activeDossierNumber: dossierNumber,
      };
    }),

  /** Renvoyer l'OTP si expiré */
  resendApplicationOtp: publicProcedure
    .input(z.object({
      dossierNumber: z.string().max(50),
    }))
    .mutation(async ({ input, ctx }) => {
      const perDossier = otpResendLimiter.check(`resend:${input.dossierNumber}`);
      const client = clientKeyOf(ctx?.req as any);
      const perClient = client ? otpResendClientLimiter.check(client) : ({ allowed: true } as const);
      if (!perDossier.allowed || !perClient.allowed) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Trop de demandes de code. Réessayez dans quelques minutes." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });

      const [app] = await db
        .select()
        .from(applications)
        .where(eq(applications.dossierNumber, input.dossierNumber))
        .limit(1);

      if (!app) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });
      if (app.emailVerified) throw new TRPCError({ code: "BAD_REQUEST", message: "Email déjà vérifié" });

      // Générer un nouvel OTP
      const emailOtp = randomInt(100000, 1000000).toString();
      const emailOtpExpiresAt = new Date(Date.now() + 15 * 60 * 1000); // Expire dans 15 minutes

      await db.update(applications)
        .set({ emailOtp, emailOtpExpiresAt })
        .where(eq(applications.dossierNumber, input.dossierNumber));

      // Envoyer le nouvel OTP
      Promise.resolve().then(() => sendVerificationOtp(app.email, app.fullName, emailOtp))
        .catch(err => console.error("[Email] OTP resend error:", err));

      return {
        dossierNumber: input.dossierNumber,
        message: "Nouveau code OTP envoyé par email",
      };
    }),

  /** Vérifier l'OTP et initialiser le paiement CinetPay */
  verifyApplicationOtp: publicProcedure
    .input(z.object({
      dossierNumber: z.string().max(50),
      otp: z.string().length(6),
    }))
    .mutation(async ({ input }) => {
      // Code à 6 chiffres sur un numéro de dossier énumérable : sans plafond, la force brute était réaliste.
      const attempt = otpVerifyLimiter.check(`verify:${input.dossierNumber}`);
      if (!attempt.allowed) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: `Trop de tentatives. Réessayez dans ${Math.ceil((attempt as { retryAfterSeconds: number }).retryAfterSeconds / 60)} minute(s).` });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });
      const siteId = process.env.CINETPAY_SITE_ID ?? "";
      const apiKey = process.env.CINETPAY_API_KEY ?? "";
      const baseUrl = process.env.APP_BASE_URL ?? "https://www.3mtravelagency.com";

      const [app] = await db
        .select()
        .from(applications)
        .where(eq(applications.dossierNumber, input.dossierNumber))
        .limit(1);

      if (!app) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });
      if (app.emailVerified) throw new TRPCError({ code: "BAD_REQUEST", message: "Email déjà vérifié" });
      if (app.emailOtp !== input.otp) throw new TRPCError({ code: "BAD_REQUEST", message: "Code OTP invalide" });
      if (!app.emailOtpExpiresAt || app.emailOtpExpiresAt < new Date()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Code OTP expiré (15 minutes)" });
      }

      // Marquer l'email comme vérifié
      await db.update(applications)
        .set({ emailVerified: true, emailOtp: null, emailOtpExpiresAt: null })
        .where(eq(applications.dossierNumber, input.dossierNumber));

      // Initialiser le paiement CinetPay
      if (!siteId || !apiKey) {
        return {
          dossierNumber: input.dossierNumber,
          paymentUrl: null as string | null,
          demoMode: true,
          message: "Email vérifié (mode démo — CinetPay non configuré)",
        };
      }

      try {
        const result = await initCinetPayTransaction({
          transactionId: app.paymentTransactionId ?? "",
          amount: app.paymentAmount ?? proposedOpeningFee(app.visaType),
          currency: "XAF",
          description: `Ouverture dossier immigration 3M TRAVEL AGENCY — ${input.dossierNumber}`,
          customerName: app.fullName,
          customerEmail: app.email,
          customerPhone: app.whatsappNumber,
          returnUrl: `${baseUrl}/payment-success?dossier=${input.dossierNumber}`,
          notifyUrl: `${baseUrl}/api/cinetpay/webhook`,
          siteId,
          apiKey,
        });

        return {
          dossierNumber: input.dossierNumber,
          paymentUrl: result.paymentUrl as string | null,
          demoMode: false,
          message: "Email vérifié — redirection vers le paiement",
        };
      } catch (err) {
        console.error("[CinetPay] Init error:", err);
        return {
          dossierNumber: input.dossierNumber,
          paymentUrl: null as string | null,
          demoMode: true,
          message: "Email vérifié — paiement à effectuer manuellement",
        };
      }
    }),

  /** Initier un paiement CinetPay direct depuis la progression */
  initiateCinetPayPayment: publicProcedure
    .input(z.object({
      dossierNumber: z.string().max(50),
      email: z.string().email().max(320),
      paymentMethod: z.enum(["mtn", "orange", "card"]).optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });
      const siteId = process.env.CINETPAY_SITE_ID ?? "";
      const apiKey = process.env.CINETPAY_API_KEY ?? "";
      const baseUrl = process.env.APP_BASE_URL ?? "https://www.3mtravelagency.com";

      const [app] = await db
        .select()
        .from(applications)
        .where(eq(applications.dossierNumber, input.dossierNumber))
        .limit(1);

      if (!app) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });
      if (app.paymentStatus === "SUCCESS") throw new TRPCError({ code: "BAD_REQUEST", message: "Paiement déjà effectué" });
      if (app.email.toLowerCase() !== input.email.trim().toLowerCase()) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Les informations de dossier ne correspondent pas." });
      }

      // Initialiser le paiement CinetPay
      if (!siteId || !apiKey) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le paiement en ligne est temporairement indisponible." });
      }

      try {
        const transactionId = app.paymentTransactionId ?? `3M-${app.dossierNumber}-${randomBytes(16).toString("hex")}`;
        const amount = app.paymentAmount ?? proposedOpeningFee(app.visaType);
        const result = await initCinetPayTransaction({
          transactionId,
          amount,
          currency: "XAF",
          description: `Paiement dossier immigration 3M TRAVEL AGENCY — ${input.dossierNumber}`,
          customerName: app.fullName,
          customerEmail: input.email,
          customerPhone: app.whatsappNumber,
          returnUrl: `${baseUrl}/payment-success?dossier=${input.dossierNumber}`,
          notifyUrl: `${baseUrl}/api/cinetpay/webhook`,
          siteId,
          apiKey,
        });

        await db.update(applications).set({
          paymentStatus: "PENDING",
          paymentTransactionId: transactionId,
          paymentAmount: amount,
          paymentCurrency: "XAF",
          paymentMethod: null,
        }).where(eq(applications.id, app.id));

        return {
          dossierNumber: input.dossierNumber,
          paymentUrl: result.paymentUrl as string | null,
          message: "Paiement initié",
        };
      } catch (err) {
        console.error("[CinetPay] Init error:", err);
        if (err instanceof TRPCError) throw err;
        throw new TRPCError({ code: "BAD_GATEWAY", message: "Impossible d’initialiser le paiement sécurisé." });
      }
    }),

  /** Initier le paiement du dossier courant sans exposer l’e-mail ni le numéro à un endpoint public */
  initiateMyCinetPayPayment: candidateProcedure
    .input(z.object({ paymentMethod: z.enum(["mtn", "orange", "card"]).optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });
      const siteId = process.env.CINETPAY_SITE_ID ?? "";
      const apiKey = process.env.CINETPAY_API_KEY ?? "";
      const baseUrl = process.env.APP_BASE_URL ?? "https://www.3mtravelagency.com";
      const [app] = await db
        .select()
        .from(applications)
        .where(eq(applications.candidateId, ctx.candidate.id))
        .orderBy(desc(applications.createdAt))
        .limit(1);
      if (!app) throw new TRPCError({ code: "NOT_FOUND", message: "Aucun dossier en ligne trouvé pour votre compte." });
      if (app.paymentStatus === "SUCCESS") throw new TRPCError({ code: "BAD_REQUEST", message: "Les frais d’ouverture ont déjà été réglés." });
      if (!siteId || !apiKey) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le paiement en ligne est temporairement indisponible. Contactez votre conseiller." });

      const transactionId = app.paymentTransactionId ?? `3M-${app.dossierNumber}-${randomBytes(16).toString("hex")}`;
      const amount = app.paymentAmount ?? proposedOpeningFee(app.visaType);
      const result = await initCinetPayTransaction({
        transactionId,
        amount,
        currency: "XAF",
        description: `Frais d’ouverture de dossier 3M TRAVEL AGENCY — ${app.dossierNumber}`,
        customerName: app.fullName,
        customerEmail: app.email,
        customerPhone: app.whatsappNumber,
        returnUrl: `${baseUrl}/payment-success?dossier=${app.dossierNumber}`,
        notifyUrl: `${baseUrl}/api/cinetpay/webhook`,
        siteId,
        apiKey,
      });

      await db.update(applications).set({
        paymentStatus: "PENDING",
        paymentTransactionId: transactionId,
        paymentAmount: amount,
        paymentCurrency: "XAF",
        paymentMethod: input.paymentMethod ?? null,
      }).where(eq(applications.id, app.id));

      return { dossierNumber: app.dossierNumber, paymentUrl: result.paymentUrl, amount, currency: "XAF" as const };
    }),

  /**
   * Récupérer un dossier par son numéro, pour les pages de paiement publiques (CinetPayPayment, PaymentSuccess).
   * Le numéro `3M-AAAA-NNNN` ne compte que 10 000 valeurs par an : il est énumérable, donc jamais un secret.
   * On ne renvoie que ce que ces deux pages affichent ; l'ancienne version renvoyait la ligne entière
   * (passeport, CV, date de naissance, revenus, notes admin, empreinte du code secret de paiement…).
   * `getMyApplications` (lecture publique par `candidateId` numérique, sans appelant) a été retirée.
   */
  getApplicationByDossierNumber: publicProcedure
    .input(z.object({ dossierNumber: z.string().max(50) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });
      const [app] = await db
        .select({
          dossierNumber: applications.dossierNumber,
          fullName: applications.fullName,
          email: applications.email,
          whatsappNumber: applications.whatsappNumber,
          destination: applications.destination,
          paymentAmount: applications.paymentAmount,
          paymentCurrency: applications.paymentCurrency,
          paymentTransactionId: applications.paymentTransactionId,
          paymentDate: applications.paymentDate,
          paymentMethod: applications.paymentMethod,
          // Statut réel du règlement : la page de retour de paiement n'affiche « reçu » qu'après confirmation (webhook ou validation agence).
          paymentStatus: applications.paymentStatus,
          visaType: applications.visaType,
        })
        .from(applications)
        .where(eq(applications.dossierNumber, input.dossierNumber))
        .limit(1);
      if (!app) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });
      const { visaType, ...publicApp } = app;
      // Même règle que l'initiation du paiement : montant du dossier, sinon celui proposé selon le visa.
      return { ...publicApp, paymentAmount: app.paymentAmount ?? proposedOpeningFee(visaType) };
    }),

  /** Lister tous les dossiers (admin) */
  // Ouvert aux conseillers connectés par leur session d'équipe (et plus seulement au compte plateforme) : avant, chaque ouverture du tableau
  // de bord par un conseiller renvoyait « Please login », que la page prenait pour une session perdue et rechargeait toutes ses données.
  listApplications: publicProcedure
    .input(z.object({
      paymentStatus: z.enum(["ALL", "PENDING", "SUCCESS", "FAILED", "CANCELLED"]).default("ALL"),
      search: z.string().max(200).optional(),
      limit: z.number().int().min(1).max(100).default(50),
      offset: z.number().int().min(0).default(0),
      sessionToken: z.string().min(1).max(512).optional(),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user?.role !== "admin") {
        if (input.sessionToken) await requireValidAdminSession(input.sessionToken);
        else await requireAdminSessionFromCookie(ctx.req.headers.cookie);
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });
      const results: Application[] = await db
        .select()
        .from(applications)
        .orderBy(desc(applications.createdAt))
        .limit(input.limit)
        .offset(input.offset);

      let filtered = results;
      if (input.paymentStatus !== "ALL") {
        filtered = filtered.filter((a: Application) => a.paymentStatus === input.paymentStatus);
      }
      if (input.search) {
        const s = input.search.toLowerCase();
        filtered = filtered.filter((a: Application) =>
          a.fullName.toLowerCase().includes(s) ||
          a.email.toLowerCase().includes(s) ||
          a.dossierNumber.toLowerCase().includes(s) ||
          (a.whatsappNumber ?? "").includes(s)
        );
      }
      const candidateIds = filtered.map((application) => application.candidateId).filter((id): id is number => Boolean(id));
      const receipts = candidateIds.length
        ? await db
          .select()
          .from(candidateFiles)
          .where(and(inArray(candidateFiles.candidateId, candidateIds), eq(candidateFiles.fileType, "justificatif_paiement")))
          .orderBy(desc(candidateFiles.uploadedAt))
        : [];
      const receiptByCandidateId = new Map<number, typeof receipts[number]>();
      for (const receipt of receipts) {
        if (!receiptByCandidateId.has(receipt.candidateId)) receiptByCandidateId.set(receipt.candidateId, receipt);
      }
      const applicationIds = filtered.map((application) => application.id);
      const receiptAuditLogs = applicationIds.length
        ? await db.select().from(paymentAuditLogs)
          .where(inArray(paymentAuditLogs.paymentId, applicationIds))
          .orderBy(desc(paymentAuditLogs.createdAt))
          .limit(5000)
        : [];
      const receiptDeliveryByApplicationId = new Map<number, {
        status: "sent" | "failed" | "not_sent";
        lastAttemptAt: Date | null;
        lastSentAt: Date | null;
        lastFailureAt: Date | null;
      }>();
      for (const log of receiptAuditLogs) {
        if (!["receipt_sent", "receipt_resent", "receipt_failed"].includes(log.action)) continue;
        const existing = receiptDeliveryByApplicationId.get(log.paymentId) ?? {
          status: "not_sent" as const,
          lastAttemptAt: null,
          lastSentAt: null,
          lastFailureAt: null,
        };
        if (!existing.lastAttemptAt) {
          existing.lastAttemptAt = log.createdAt;
          existing.status = log.action === "receipt_failed" ? "failed" : "sent";
        }
        if (!existing.lastSentAt && ["receipt_sent", "receipt_resent"].includes(log.action)) existing.lastSentAt = log.createdAt;
        if (!existing.lastFailureAt && log.action === "receipt_failed") existing.lastFailureAt = log.createdAt;
        receiptDeliveryByApplicationId.set(log.paymentId, existing);
      }
      // Le montant par défaut (65 000 XAF) n'est qu'une proposition : un dossier n'a un montant confirmé que si un
      // administrateur l'a fixé (action « opening_fee_set » dans le journal), exactement et sans limite de récence.
      const feeSetRows = applicationIds.length
        ? await db.select({ paymentId: paymentAuditLogs.paymentId }).from(paymentAuditLogs)
          .where(and(inArray(paymentAuditLogs.paymentId, applicationIds), eq(paymentAuditLogs.action, "opening_fee_set")))
        : [];
      const openingFeeSetIds = new Set(feeSetRows.map((row) => row.paymentId));
      return filtered.map((application) => ({
        ...application,
        // Référence à AFFICHER (COMPTE-… avant paiement, 3M-… après) ; `dossierNumber` reste la clé technique.
        displayReference: evaluationDisplayReference(application) ?? application.dossierNumber,
        destination: application.destination,
        visaType: application.visaType,
        openingFeeConfirmed: openingFeeSetIds.has(application.id),
        paymentReceipt: application.candidateId ? receiptByCandidateId.get(application.candidateId) ?? null : null,
        paymentReceiptDelivery: receiptDeliveryByApplicationId.get(application.id) ?? {
          status: "not_sent" as const,
          lastAttemptAt: null,
          lastSentAt: null,
          lastFailureAt: null,
        },
      }));
    }),

  /**
   * Fixer le montant des frais d'ouverture d'un dossier : il dépend du type de profil et doit être confirmé par écrit
   * au candidat avant tout paiement. Impossible une fois le paiement validé (annuler d'abord la validation).
   */
  adminSetOpeningFee: protectedProcedure
    .input(z.object({
      id: z.number().int().positive(),
      amount: z.number().int().min(MIN_OPENING_FEE_XAF).max(MAX_OPENING_FEE_XAF),
      reason: z.string().trim().min(3).max(500),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Accès réservé aux administrateurs" });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });

      const application = (await db.select().from(applications).where(eq(applications.id, input.id)).limit(1))[0];
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });
      if (application.paymentStatus === "SUCCESS") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Le paiement de ce dossier est déjà validé : le montant ne peut plus être modifié. Annulez d’abord la validation si une correction est nécessaire." });
      }

      const previous = application.paymentAmount ?? proposedOpeningFee(application.visaType);
      if (previous === input.amount && application.paymentExpectedAmount === input.amount) {
        return { id: application.id, amount: input.amount, previousAmount: previous, changed: false as const };
      }

      // Une transaction en ligne déjà ouverte l'a été à l'ancien montant : on la libère pour que le prochain paiement
      // parte au bon montant. Les références saisies à la main (Orange Money, virement…) ne sont jamais effacées.
      const transactionId = application.paymentTransactionId ?? "";
      const releaseOnlineTransaction = application.paymentStatus === "PENDING" && /^(TX-)?3M-/.test(transactionId);
      await db.update(applications)
        .set({
          paymentAmount: input.amount,
          paymentExpectedAmount: input.amount,
          ...(releaseOnlineTransaction ? { paymentTransactionId: null } : {}),
        })
        .where(eq(applications.id, application.id));

      await db.insert(paymentAuditLogs).values({
        adminName: ctx.user.name || "Administrateur",
        adminEmail: ctx.user.email || "",
        action: "opening_fee_set",
        paymentId: application.id,
        candidateEmail: application.email,
        amount: formatXaf(input.amount, application.paymentCurrency ?? "XAF"),
        details: `Frais d'ouverture du dossier ${application.dossierNumber} : ${formatXaf(previous)} → ${formatXaf(input.amount)}. Motif : ${input.reason}${releaseOnlineTransaction ? " (transaction en ligne précédente libérée)" : ""}`,
      });

      return { id: application.id, amount: input.amount, previousAmount: previous, changed: true as const };
    }),

  /**
   * Corrige le montant confirmé et/ou la référence de paiement d’un dossier déjà validé (SUCCESS).
   * Ne change pas le statut du dossier ni n’annule le paiement — uniquement le reçu et la trace.
   */
  adminCorrectPaymentDetails: protectedProcedure
    .input(z.object({
      id: z.number().int().positive(),
      confirmedAmount: z.number().int().min(MIN_OPENING_FEE_XAF).max(MAX_OPENING_FEE_XAF).optional(),
      paymentReference: z.string().trim().min(1).max(255).optional(),
      reason: z.string().trim().min(5).max(500),
    }).refine((value) => value.confirmedAmount != null || Boolean(value.paymentReference?.trim()), {
      message: "Indiquez un montant confirmé et/ou une référence de paiement à corriger.",
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Accès réservé aux administrateurs" });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });

      const application = (await db.select().from(applications).where(eq(applications.id, input.id)).limit(1))[0];
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });
      if (application.paymentStatus !== "SUCCESS") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "La correction du reçu n’est disponible qu’après validation du paiement. Pour un dossier en attente, utilisez « Modifier le montant » ou validez le paiement avec la bonne référence." });
      }

      const previousAmount = application.paymentConfirmedAmount ?? application.paymentAmount ?? proposedOpeningFee(application.visaType);
      const previousReference = application.paymentTransactionId ?? "";
      const nextAmount = input.confirmedAmount ?? previousAmount;
      const nextReference = input.paymentReference?.trim() || previousReference;
      if (nextAmount === previousAmount && nextReference === previousReference) {
        return {
          id: application.id,
          confirmedAmount: previousAmount,
          paymentReference: previousReference,
          previousAmount,
          previousReference,
          changed: false as const,
        };
      }

      await db.update(applications)
        .set({
          paymentConfirmedAmount: nextAmount,
          paymentAmount: nextAmount,
          paymentExpectedAmount: application.paymentExpectedAmount ?? nextAmount,
          paymentTransactionId: nextReference || application.paymentTransactionId,
        })
        .where(eq(applications.id, application.id));

      await db.insert(paymentAuditLogs).values({
        adminName: ctx.user.name || "Administrateur",
        adminEmail: ctx.user.email || "",
        action: "payment_details_corrected",
        paymentId: application.id,
        candidateEmail: application.email,
        amount: formatXaf(nextAmount, application.paymentCurrency ?? "XAF"),
        details: `Correction reçu dossier ${application.dossierNumber} : montant ${formatXaf(previousAmount)} → ${formatXaf(nextAmount)} ; référence « ${previousReference || "—"} » → « ${nextReference || "—"} ». Motif : ${input.reason}`,
      });

      return {
        id: application.id,
        confirmedAmount: nextAmount,
        paymentReference: nextReference,
        previousAmount,
        previousReference,
        changed: true as const,
      };
    }),

  /** Valider ou annuler un paiement depuis le tableau de bord administrateur. */
  adminUpdatePaymentStatus: protectedProcedure
    .input(z.object({
      id: z.number().int().positive(),
      paymentStatus: z.enum(["SUCCESS", "FAILED", "CANCELLED"]),
      paymentReference: z.string().trim().max(255).optional(),
      expectedAmount: z.number().int().nonnegative().max(100000000).optional(),
      confirmedAmount: z.number().int().nonnegative().max(100000000).optional(),
      adminNotes: z.string().max(2000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Accès réservé aux administrateurs" });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });

      const application = (await db.select().from(applications).where(eq(applications.id, input.id)).limit(1))[0];
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });

      const isValidated = input.paymentStatus === "SUCCESS";
      const isCancelValidated = input.paymentStatus === "CANCELLED" && application.paymentStatus === "SUCCESS";
      if (isValidated && application.paymentStatus === "SUCCESS" && application.paymentValidatedAt) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Le paiement est déjà confirmé par ${application.paymentValidatedBy || "un conseiller"} le ${new Date(application.paymentValidatedAt).toLocaleString("fr-FR")}. Aucune seconde validation n’est nécessaire.` });
      }
      if (isCancelValidated && (!input.adminNotes || input.adminNotes.trim().length < 5)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Un motif d’au moins 5 caractères est obligatoire pour annuler un paiement déjà validé." });
      }
      if (isValidated) {
        // La validation conseiller peut être faite sans référence saisie : cela couvre les paiements en agence et les validations manuelles documentées.
        // Une référence Orange Money déjà connue est conservée lorsqu’elle existe ; sinon la trace VALIDATION_MANUELLE est enregistrée.
      }
      const validatedAt = isValidated ? new Date() : isCancelValidated ? null : application.paymentValidatedAt;
      const canStartTreatment = isValidated && application.agreementSigned && application.evaluationDeliveryStatus === "sent";
      const nextDossierStatus = isCancelValidated && ["paye", "en_attente_documents", "documents_recus"].includes(application.dossierStatus)
        ? "en_attente_paiement"
        : canStartTreatment
          ? "paye"
          : application.dossierStatus;
      await db.update(applications)
        .set({
          paymentStatus: input.paymentStatus,
          paymentDate: isValidated ? new Date() : application.paymentDate,
          paymentMethod: isValidated ? (application.paymentMethod || "VALIDATION_AGENCE") : application.paymentMethod,
          paymentTransactionId: input.paymentReference?.trim() || application.paymentTransactionId || "VALIDATION_MANUELLE",
          paymentExpectedAmount: input.expectedAmount ?? application.paymentExpectedAmount ?? application.paymentAmount ?? proposedOpeningFee(application.visaType),
          paymentConfirmedAmount: isValidated ? (input.confirmedAmount ?? application.paymentConfirmedAmount ?? application.paymentAmount ?? proposedOpeningFee(application.visaType)) : isCancelValidated ? null : application.paymentConfirmedAmount,
          paymentValidatedAt: validatedAt,
          paymentValidatedBy: isValidated ? (ctx.user.email || ctx.user.name || "Administrateur") : isCancelValidated ? null : application.paymentValidatedBy,
          dossierStatus: nextDossierStatus as typeof application.dossierStatus,
          ...(input.adminNotes !== undefined ? { adminNote: input.adminNotes } : {}),
        })
        .where(eq(applications.id, input.id));

      await db.insert(paymentAuditLogs).values({
        adminName: ctx.user.name || "Administrateur",
        adminEmail: ctx.user.email || "",
        action: isCancelValidated ? "cancelled_validated" : input.paymentStatus === "SUCCESS" ? "confirmed" : input.paymentStatus.toLowerCase(),
        paymentId: application.id,
        candidateEmail: application.email,
        amount: `${application.paymentAmount ?? proposedOpeningFee(application.visaType)} ${application.paymentCurrency ?? "XAF"}`,
        details: input.adminNotes || `Statut de paiement défini sur ${input.paymentStatus} pour le dossier ${application.dossierNumber}`,
      });

      // Notification visible dans l’espace client : confirmation ou demande de correction.
      if (application.candidateId) {
        const caseRow = (await db.select({ id: cases.id }).from(cases).where(eq(cases.legacyApplicationId, application.id)).limit(1))[0];
        const isValidated = input.paymentStatus === "SUCCESS";
        const isRejected = input.paymentStatus === "CANCELLED" || input.paymentStatus === "FAILED";
        await db.insert(clientNotifications).values({
          candidateId: application.candidateId,
          caseId: caseRow?.id,
          type: isValidated ? "payment_validated" : "payment_action_required",
          title: isValidated
            ? "Paiement validé — quittance disponible"
            : isCancelValidated
              ? "Paiement annulé — dossier remis en attente"
              : "Votre paiement nécessite une correction",
          body: isValidated
            ? `Votre versement de ${application.paymentAmount ?? proposedOpeningFee(application.visaType)} ${application.paymentCurrency ?? "XAF"} pour le dossier ${application.dossierNumber} a été validé. Votre quittance PDF est maintenant disponible dans l’espace client.`
            : isCancelValidated
              ? `Le paiement validé du dossier ${application.dossierNumber} a été annulé par l’administration. Motif : ${input.adminNotes || "Correction administrative."} Un nouveau règlement est nécessaire pour poursuivre.`
              : `Le justificatif de paiement du dossier ${application.dossierNumber} n’a pas pu être validé. Motif : ${input.adminNotes || "Veuillez contacter l’administration ou déposer un nouveau reçu."}`,
          actionUrl: "/mon-espace",
        });
      }

      // Paiement confirmé : le reçu et le Protocole d'accord N°01 partent ENSEMBLE (un seul e-mail, deux PDF).
      // Sans doublon si la validation est répétée ; un échec n'annule pas la validation (bouton de relance côté admin).
      let packageSent = false;
      let packageError: string | null = null;
      if (input.paymentStatus === "SUCCESS" && application.paymentStatus !== "SUCCESS") {
        try {
          packageSent = (await sendReceiptAndProtocol(db, { source: "online", id: application.id }, { email: ctx.user.email || ctx.user.name || "Administrateur" })).sent;
        } catch (error) {
          packageError = error instanceof TRPCError ? error.message : "Le reçu et le protocole n’ont pas pu être envoyés.";
          console.error("[Payment] receipt + protocol package failed", { applicationId: application.id, error });
        }
      }

      if (input.paymentStatus === "SUCCESS" && application.paymentStatus !== "SUCCESS") {
        try {
          await normalizeAfterOpeningPayment(db, {
            source: "online",
            dossierId: application.id,
            candidateEmail: application.email,
            adminEmail: ctx.user.email || ctx.user.name,
          });
        } catch (normalizationError) {
          console.error("[Payment] automatic reference normalization failed", { applicationId: application.id, normalizationError });
        }
      }

      return {
        success: true,
        dossierNumber: application.dossierNumber,
        paymentStatus: input.paymentStatus,
        agreementRequired: isValidated && !application.agreementSigned,
        packageSent,
        packageError,
      };
    }),

  /** Envoie une confirmation de paiement uniquement après validation manuelle et journalise le résultat. */
  adminSendPaymentReceipt: protectedProcedure
    .input(z.object({
      id: z.number().int().positive(),
      deliveryMode: z.enum(["initial", "resend"]).default("initial"),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Accès réservé aux administrateurs" });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });

      const application = (await db.select().from(applications).where(eq(applications.id, input.id)).limit(1))[0];
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });
      if (application.paymentStatus !== "SUCCESS") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le reçu ne peut être envoyé qu’après validation du paiement" });
      }
      if (!application.email) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Aucune adresse e-mail client n’est disponible pour ce dossier" });
      }
      const [approval] = await db.select().from(paymentReceiptApprovals).where(and(eq(paymentReceiptApprovals.source, "online"), eq(paymentReceiptApprovals.paymentId, application.id), eq(paymentReceiptApprovals.candidateEmail, application.email))).orderBy(desc(paymentReceiptApprovals.approvedAt)).limit(1);
      if (!approval) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le reçu doit être validé et signé par un administrateur avant son envoi" });
      }

      try {
        const receiptInput = {
          dossierNumber: application.dossierNumber,
          fullName: application.fullName,
          email: application.email,
          amount: Number(application.paymentConfirmedAmount ?? application.paymentAmount ?? proposedOpeningFee(application.visaType)),
          currency: application.paymentCurrency ?? "XAF",
          paymentDate: application.paymentDate ?? application.paymentValidatedAt ?? new Date(),
          paymentMethod: application.paymentMethod || "Validation administrative",
          paymentReference: application.paymentTransactionId,
          validatedBy: application.paymentValidatedBy || ctx.user.email || "Administrateur",
          destination: application.destination,
          visaType: application.visaType,
          receiptApprovedAt: approval.approvedAt,
          receiptSignatureLabel: approval.signatureLabel,
          receiptSignatureHash: approval.signatureHash,
        };
        const { tryIssueVerificationCode } = await import("../services/documentVerification");
        const receiptVerification = await tryIssueVerificationCode(db, { kind: "receipt", dossierNumber: application.dossierNumber, holderName: application.fullName, amount: receiptInput.amount, currency: String(receiptInput.currency), fingerprint: `${receiptInput.amount}|${receiptInput.currency}` });
        const { assignReceiptNumber } = await import("../services/receiptNumbers");
        const { openingRefundMentionFor: refundFor } = await import("../services/documentDrafts");
        const receiptWithQr = { ...receiptInput, refundMention: await refundFor(db, { source: "online", id: application.id }), verification: receiptVerification, receiptNumber: await assignReceiptNumber(db, `open:online:${application.id}`) };
        const receiptPdf = await buildPaymentReceiptPdf(receiptWithQr);
        await sendGenericEmail({
          to: application.email,
          subject: `Reçu de confirmation de paiement — Dossier ${application.dossierNumber}`,
          html: buildPaymentReceiptEmailHtml(receiptWithQr),
          attachments: [{ filename: `Recu-paiement-${application.dossierNumber}.pdf`, content: receiptPdf, contentType: "application/pdf" }],
        });
      } catch (error) {
        console.error("payment receipt delivery failed", { applicationId: application.id, error });
        try {
          await db.insert(paymentAuditLogs).values({
            adminName: ctx.user.name || "Administrateur",
            adminEmail: ctx.user.email || "",
            action: "receipt_failed",
            paymentId: application.id,
            candidateEmail: application.email,
            amount: `${application.paymentAmount ?? proposedOpeningFee(application.visaType)} ${application.paymentCurrency ?? "XAF"}`,
            details: `Échec de remise du reçu pour le dossier ${application.dossierNumber}. Aucun détail SMTP sensible n’est exposé.`,
          });
        } catch (auditError) {
          console.error("payment receipt failure audit could not be written", { applicationId: application.id, auditError });
        }
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "L’e-mail de confirmation n’a pas pu être envoyé. Réessayez après vérification du service e-mail." });
      }

      await db.insert(paymentAuditLogs).values({
        adminName: ctx.user.name || "Administrateur",
        adminEmail: ctx.user.email || "",
        action: input.deliveryMode === "resend" ? "receipt_resent" : "receipt_sent",
        paymentId: application.id,
        candidateEmail: application.email,
        amount: `${application.paymentAmount ?? proposedOpeningFee(application.visaType)} ${application.paymentCurrency ?? "XAF"}`,
        details: `${input.deliveryMode === "resend" ? "Confirmation de paiement renvoyée" : "Confirmation de paiement envoyée"} après validation manuelle du dossier ${application.dossierNumber}`,
      });

      return { success: true, dossierNumber: application.dossierNumber, deliveryMode: input.deliveryMode };
    }),

  /** Changer le statut d'un dossier (admin) */
  updateApplicationStatus: protectedProcedure
    .input(z.object({
      id: z.number().int(),
      dossierStatus: z.enum(["nouveau", "en_evaluation", "bilan_envoye", "en_attente_paiement", "paye", "en_attente_documents", "documents_recus", "soumis_agences", "en_cours_recrutement", "contrat_obtenu", "visa_approuve", "refuse"]),
      adminNote: z.string().max(2000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Accès réservé aux administrateurs" });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });
      const application = (await db.select().from(applications).where(eq(applications.id, input.id)).limit(1))[0];
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });
      assertApplicationCanEnterStatus(application, input.dossierStatus);
      await db.update(applications)
        .set({
          dossierStatus: input.dossierStatus,
          ...(input.adminNote !== undefined ? { adminNote: input.adminNote } : {}),
        })
        .where(eq(applications.id, input.id));
      return { success: true };
    }),

  /** Envoyer le rapport d'évaluation automatique par email */
  sendEvaluationReport: protectedProcedure
    .input(z.object({
      applicationId: z.number().int().positive(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Accès réservé aux administrateurs" });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });
      
      const [app] = await db
        .select()
        .from(applications)
        .where(eq(applications.id, input.applicationId))
        .limit(1);
      
      if (!app) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });
      
      // Générer le rapport HTML
      const reportHtml = generateEvaluationReportHTML(app);
      
      // Envoyer par email
      try {
        await sendEvisaStatusUpdateEmail(app.email, app.fullName, app.dossierNumber, app.destination, "processing", reportHtml);
        return { success: true, message: "Rapport d'évaluation envoyé avec succès" };
      } catch (err) {
        console.error("[Evaluation Report] Send error:", err);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Erreur lors de l'envoi du rapport" });
      }
    }),

  /** Envoyer les rapports d'évaluation à tous les dossiers non évalués */
  sendBulkEvaluationReports: protectedProcedure
    .input(z.object({
      dossierStatus: z.string().max(50).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Accès réservé aux administrateurs" });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });
      
      // Récupérer les dossiers non évalués (status = "nouveau")
      const apps = await db
        .select()
        .from(applications)
        .where(eq(applications.dossierStatus, "nouveau"))
        .limit(100);
      
      let successCount = 0;
      let errorCount = 0;
      
      for (const app of apps) {
        try {
          const reportHtml = generateEvaluationReportHTML(app);
          await sendEvisaStatusUpdateEmail(app.email, app.fullName, app.dossierNumber, app.destination, "processing", reportHtml);
          
          // Marquer comme "en_cours" après envoi
          await db.update(applications)
            .set({ dossierStatus: "en_attente_paiement" })
            .where(eq(applications.id, app.id));
          
          successCount++;
        } catch (err) {
          console.error(`[Evaluation Report] Error for ${app.dossierNumber}:`, err);
          errorCount++;
        }
      }
      
      return {
        success: true,
        message: `${successCount} rapports envoyés, ${errorCount} erreurs`,
        successCount,
        errorCount,
        totalProcessed: apps.length,
      };
    }),

  // `evaluateCVWithAI` a été RETIRÉE (avec son composant orphelin `ScoringForm`, monté nulle part) : publique,
  // sans authentification ni limite, elle déclenchait un appel OpenAI payant pour n'importe quel visiteur et
  // envoyait le rapport IA à l'adresse e-mail de son choix, en contournant la validation administrateur
  // obligatoire de l'évaluation. `sendCandidateMessage` (aucun appelant) l'est aussi : elle ajoutait sans borne
  // du texte dans `adminNote` sur la seule foi du couple numéro de dossier + e-mail.

  // ─── Signature du Protocole d'Accord ─────────────────────────────────────────
  // Réservée au propriétaire du dossier : l'`id` est séquentiel, et la version publique laissait n'importe qui
  // « signer » à la place d'un autre candidat (nom de signature et adresse IP enregistrés comme preuve).
  signAgreement: candidateProcedure
    .input(z.object({
      applicationId: z.number().int().positive(),
      signatureName: z.string().min(2).max(255),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'DB non disponible' });
      const [app] = await db
        .select()
        .from(applications)
        .where(and(
          eq(applications.id, input.applicationId),
          or(
            eq(applications.candidateId, ctx.candidate.id),
            sql`LOWER(${applications.email}) = LOWER(${ctx.candidate.email})`,
          ),
        ))
        .limit(1);
      if (!app) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Dossier introuvable' });
      }
      if (app.agreementSigned) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Ce protocole a déjà été signé' });
      }
      if (app.paymentStatus !== 'SUCCESS') {
        throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Le protocole ne peut être signé qu’après confirmation du paiement.' });
      }
      // Récupérer l'IP du candidat
      const ipAddress =
        (ctx as any)?.req?.headers?.['x-forwarded-for'] as string ||
        (ctx as any)?.req?.socket?.remoteAddress ||
        'unknown';
      const signedAt = Math.floor(Date.now() / 1000);
      await db
        .update(applications)
        .set({
          agreementSigned: true,
          agreementSignedAt: signedAt,
          agreementSignatureName: input.signatureName,
          agreementIpAddress: typeof ipAddress === 'string' ? ipAddress.split(',')[0].trim() : 'unknown',
        })
        .where(eq(applications.id, input.applicationId));
      console.log(`[Agreement] Signed by ${input.signatureName} for dossier ${app.dossierNumber} at ${new Date(signedAt * 1000).toISOString()}`);
      return {
        success: true,
        signedAt,
        dossierNumber: app.dossierNumber,
        message: 'Protocole d\'accord signé avec succès',
      };
    }),

  // ─── Suivi de dossier candidat (sans compte) ────────────────────────────────

  /**
   * Récupère le statut d'un dossier par numéro + email (accès public sécurisé)
   */
  getDossierStatus: publicProcedure
    .input(z.object({
      dossierNumber: z.string().trim().min(5).max(80),
      email: z.string().email().max(320),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'DB non disponible' });
      const [app] = await db
        .select()
        .from(applications)
        .where(inArray(applications.dossierNumber, dossierReferenceCandidates(input.dossierNumber)))
        .limit(1);
      const agencyId = app ? null : parseAgencyDossierReference(input.dossierNumber);
      const [agencyDossier] = agencyId
        ? await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, agencyId)).limit(1)
        : [undefined];
      const [evaluation] = !app && !agencyDossier
        ? await db.select({
          id: evaluations.id,
          referenceCode: evaluations.referenceCode,
          fullName: evaluations.fullName,
          email: evaluations.email,
          destinationCountry: evaluations.destinationCountry,
          visaType: evaluations.visaType,
          status: evaluations.status,
          reviewedAt: evaluations.reviewedAt,
          createdAt: evaluations.createdAt,
          updatedAt: evaluations.updatedAt,
        }).from(evaluations).where(inArray(evaluations.referenceCode, dossierReferenceCandidates(input.dossierNumber))).limit(1)
        : [undefined];
      if (!app && !agencyDossier && !evaluation) throw new TRPCError({ code: 'NOT_FOUND', message: 'Les informations de suivi ne correspondent à aucun dossier accessible.' });
      // Vérification email pour sécuriser l'accès
      const matchedEmail = (app ?? agencyDossier ?? evaluation)!.email.trim().toLowerCase() === input.email.trim().toLowerCase();
      if (!matchedEmail) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Les informations de suivi ne correspondent à aucun dossier accessible.' });
      }
      if (!app && !agencyDossier && evaluation) {
        return {
          id: evaluation.id,
          trackingKind: "evaluation" as const,
          dossierNumber: evaluation.referenceCode ?? `Évaluation ${evaluation.id}`,
          fullName: evaluation.fullName,
          destination: evaluation.destinationCountry ?? "Destination à confirmer",
          visaType: evaluation.visaType,
          formulaChosen: "Pré-évaluation",
          dossierStatus: evaluation.reviewedAt ? "en_cours" : "nouveau",
          paymentStatus: "NON_APPLICABLE",
          paymentDate: null,
          emailVerified: false,
          agreementSigned: false,
          agreementSignedAt: null,
          procedureTracking: null,
          evaluationReviewState: evaluation.reviewedAt ? "reviewed" as const : "pending" as const,
          createdAt: evaluation.createdAt,
          updatedAt: evaluation.updatedAt,
        };
      }
      if (!app && agencyDossier) {
        return {
          id: agencyDossier.id,
          trackingKind: "dossier" as const,
          dossierNumber: `3M-AGN-${agencyDossier.id.toString().padStart(4, "0")}`,
          fullName: agencyDossier.fullName,
          destination: agencyDossier.destination,
          visaType: agencyDossier.visaType,
          formulaChosen: "Accompagnement agence",
          dossierStatus: agencyDossier.status,
          paymentStatus: "NON_APPLICABLE",
          paymentDate: null,
          emailVerified: false,
          agreementSigned: false,
          agreementSignedAt: null,
          procedureTracking: null,
          createdAt: agencyDossier.createdAt,
          updatedAt: agencyDossier.updatedAt,
        };
      }
      const [caseRecord] = await db
        .select({
          id: cases.id,
          countryTarget: cases.countryTarget,
          caseType: cases.caseType,
          visaType: cases.visaType,
          currentStatus: cases.currentStatus,
          dueAt: cases.dueAt,
        })
        .from(cases)
        .where(eq(cases.legacyApplicationId, app!.id))
        .limit(1);

      const procedureTracking = caseRecord
        ? await (async () => {
          const requirements = await db
            .select({
              documentType: documentRequirements.documentType,
              status: documentRequirements.status,
              dueAt: documentRequirements.dueAt,
            })
            .from(documentRequirements)
            .where(eq(documentRequirements.caseId, caseRecord.id))
            .limit(100);
          const required = requirements.filter((requirement) => requirement.status !== "waived");
          const completed = required.filter((requirement) => requirement.status === "approved").length;
          const nextRequirement = required.find((requirement) => ["pending", "rejected"].includes(requirement.status));
          return {
            destination: caseRecord.countryTarget ?? app!.destination,
            procedure: caseRecord.visaType ?? caseRecord.caseType ?? app!.visaType ?? null,
            status: caseRecord.currentStatus,
            dueAt: caseRecord.dueAt,
            documents: requirements,
            summary: { required: required.length, completed },
            nextAction: nextRequirement
              ? {
                title: nextRequirement.status === "rejected" ? "Document à corriger" : "Document attendu",
                description: `Votre conseiller attend : ${nextRequirement.documentType}.`,
              }
              : {
                title: "Suivi par votre conseiller",
                description: "Votre dossier est suivi selon les étapes de votre procédure. Nous vous informerons lorsqu’une action sera requise.",
              },
          };
        })()
        : null;
      // Vue de suivi : aucun lien de document privé, note interne, score ou
      // autre donnée sensible ne doit être remis par ce point d'accès.
      return {
        id: app!.id,
        trackingKind: "dossier" as const,
        dossierNumber: app!.dossierNumber,
        fullName: app!.fullName,
        destination: app!.destination,
        visaType: app!.visaType,
        formulaChosen: app!.formulaChosen,
        dossierStatus: app!.dossierStatus,
        paymentStatus: app!.paymentStatus,
        paymentDate: app!.paymentDate,
        emailVerified: app!.emailVerified,
        agreementSigned: app!.agreementSigned,
        agreementSignedAt: app!.agreementSignedAt,
        procedureTracking,
        createdAt: app!.createdAt,
        updatedAt: app!.updatedAt,
      };
    }),

  /**
   * Admin : répondre à un candidat (ajoute une note admin)
   */
  replyToCandidate: protectedProcedure
    .input(z.object({
      applicationId: z.number().int().positive(),
      reply: z.string().min(5).max(2000),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Accès réservé aux administrateurs.' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'DB non disponible' });
      const [current] = await db
        .select({ adminNote: applications.adminNote })
        .from(applications)
        .where(eq(applications.id, input.applicationId))
        .limit(1);
      const timestamp = new Date().toLocaleString('fr-FR', { timeZone: 'Africa/Douala' });
      const newReply = `[RÉPONSE CONSEILLER — ${timestamp}]\n${input.reply}`;
      const updatedNote = current?.adminNote
        ? `${current.adminNote}\n\n${newReply}`
        : newReply;
      await db
        .update(applications)
        .set({ adminNote: updatedNote })
        .where(eq(applications.id, input.applicationId));
      return { success: true };
    }),

  // ─── Historique des rapports IA ──────────────────────────────────────────
  // `getAIReportHistory` et `getAIReport` (lectures publiques de `aiReportHistory`, contenu complet des
  // rapports, filtrables par e-mail ou sans filtre du tout) ont été RETIRÉES : aucun appelant.

  /**
   * Retenter l'envoi d'un rapport IA qui a échoué (administrateur uniquement : renvoie un e-mail au candidat)
   */
  retryAIReportSend: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      reportId: z.string().max(128),
    }))
    .mutation(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'DB non disponible' });

      try {
        const [report] = await db
          .select()
          .from(aiReportHistory)
          .where(eq(aiReportHistory.reportId, input.reportId))
          .limit(1);

        if (!report) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Rapport non trouvé' });
        }

        if (!report.reportContent) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Le contenu du rapport est vide',
          });
        }

        let emailSendSuccess = false;
        try {
          await sendEvisaStatusUpdateEmail(
            report.candidateEmail,
            report.candidateName,
            report.reportId,
            "autre",
            "processing",
            `<pre style="font-family: monospace; white-space: pre-wrap;">${sanitizeClientCommunicationHtml(report.reportContent)}</pre>`
          );
          emailSendSuccess = true;

          // Mettre à jour l'historique
          await db
            .update(aiReportHistory)
            .set({
              sendStatus: 'sent',
              sentAt: new Date(),
              sendAttempts: (report.sendAttempts || 0) + 1,
              lastSendError: null,
            })
            .where(eq(aiReportHistory.reportId, input.reportId));
        } catch (emailErr) {
          console.error('[AI Report Retry] Email send error:', emailErr);

          // Mettre à jour l'historique avec l'erreur
          await db
            .update(aiReportHistory)
            .set({
              sendStatus: 'failed',
              sendAttempts: (report.sendAttempts || 0) + 1,
              lastSendError: emailErr instanceof Error ? emailErr.message : 'Erreur d\'envoi inconnue',
            })
            .where(eq(aiReportHistory.reportId, input.reportId));
        }

        return {
          success: emailSendSuccess,
          message: emailSendSuccess
            ? 'Rapport renvoyé avec succès'
            : 'Erreur lors de l\'envoi du rapport',
        };
      } catch (err) {
        console.error('[AI Report Retry] Error:', err);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Erreur lors du renvoi du rapport',
        });
      }
    }),
});
