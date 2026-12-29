import { confirmedTotalOf, onlinePaymentClosedReason, payableTotalOf, withConfirmedTotal, withoutServerFareKeys } from "../../shared/flightAmounts";
import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, notInArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  flightBookingRequestHistory,
  flightBookingRequests,
  flightLoyaltyAccounts,
  flightLoyaltyTransactions,
  flightPartnerQuotes,
  passportScanRequests,
} from "../../drizzle/schema";
import { invokeLLM } from "../_core/llm";
import { publicProcedure, router } from "../_core/trpc";
import { requireValidAdminSession } from "./adminAuth";

/** Fiche de voyage PDF jointe à l'e-mail d'émission ; sans elle (échec de génération), l'e-mail part quand même. */
function sheetAttachments(booking: { requestRef: string; flightData: unknown; passengerData: unknown }, pnrReference: string) {
  const attachment = travelSheetAttachment({ requestRef: booking.requestRef, pnrReference, flightData: booking.flightData, passengerData: booking.passengerData, issuedAt: new Date() });
  return attachment ? [attachment] : undefined;
}

const issuedRoute = (flightData: unknown): string => {
  const summary = getFlightEmailSummary((flightData && typeof flightData === "object" ? flightData : {}) as Record<string, unknown>);
  return `${summary.origin} → ${summary.destination}`;
};

function esc(v: string): string { return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

// Demande de réservation publique : chaque envoi écrit en base et déclenche un e-mail à l'agence puis au client.
// Sans plafond, c'était un moyen de saturer la file des conseillers et d'envoyer des e-mails à des tiers.
const bookingRequestGuard = createSubmissionGuard({
  perClient: { limit: 8, windowMs: 60 * 60_000 },
  perEmail: { limit: 4, windowMs: 60 * 60_000 },
  global: { limit: 200, windowMs: 60 * 60_000 },
});
import { candidateProcedure, findCandidateFromAuthorizationHeader, getOrCreateCandidateForPlatformUser } from "./candidate";
import { getDb } from "../db";
import { sendEmail } from "../_core/email";
import { createSubmissionGuard } from "../_core/publicRateLimit";
import { notifyAdmins } from "./adminNotifications";
import { buildDeskAlertEmail, resolveDeskRecipients, resolveDeskWhatsApp } from "../services/flightDeskAlert";
import { extractDeskAlertData } from "../../shared/flightDeskAlert";
import { buildBookingConfirmationEmail, renderFlightLegsHtml } from "../services/flightBookingConfirmation";
import { buildPaymentDeclaredAlert, buildPaymentDecisionEmail, paymentHintHtml, refusePaymentDecision, refuseStatusChange } from "../services/flightWorkflow";
import { fareRefusal, pnrReferenceRefusal, travelerRefusal } from "../services/flightGuards";
import { sendFlightWhatsApp } from "../services/flightWhatsApp";
import { travelSheetAttachment } from "../services/flightTravelSheet";
import { storageGetSignedUrl, storagePut } from "../storage";
import { jsPDF } from "jspdf";
import { applyLetterhead, letterheadLayout, type LetterheadOptions } from "../../shared/brandLetterhead";
import { loadBrandLogo } from "../utils/brandLogo";
import "jspdf-autotable";
import QRCode from "qrcode";
import { analyzeDocumentReadability } from "../documentReadabilityService";
import { automaticFlightPriority } from "../../shared/flightUrgency";
import { readFlightTestIds, setFlightTest } from "../services/flightTestMarkers";

const MAX_SCAN_BYTES = 6 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const requestStatus = [
  "pending_review",
  "assigned",
  "needs_info",
  "revalidated",
  "awaiting_payment",
  "issued",
  "cancelled",
] as const;
const requestPriority = ["low", "normal", "high", "urgent"] as const;
const issuanceCheckKeys = ["identity_verified", "passport_valid", "fare_revalidated", "payment_verified", "pnr_document_ready"] as const;

export function hasCompleteIssuanceChecklist(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const checklist = value as Record<string, unknown>;
  return issuanceCheckKeys.every((key) => checklist[key] === true);
}
const customerStatusLabels: Record<(typeof requestStatus)[number], string> = {
  pending_review: "En cours de vérification",
  assigned: "Prise en charge par un conseiller",
  needs_info: "Informations complémentaires requises",
  revalidated: "Réservation revalidée",
  awaiting_payment: "En attente de paiement",
  issued: "Document de voyage disponible",
  cancelled: "Réservation annulée",
};

type FlightPassengerData = Record<string, unknown>;

function extractCandidatePhone(passengers: FlightPassengerData[]) {
  const value = passengers[0]?.phone ?? passengers[0]?.phoneNumber ?? passengers[0]?.telephone;
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 32) : null;
}

export function resolveBookingRequester(
  passenger: FlightPassengerData,
  candidate: { id: number; email: string } | null,
) {
  const email = typeof passenger.email === "string" ? passenger.email.trim().toLowerCase() : "";
  const fullName = typeof passenger.fullName === "string" ? passenger.fullName.trim() : "";
  if (!z.string().email().max(320).safeParse(email).success || fullName.length < 2) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Le nom complet et une adresse e-mail valide du passager sont requis." });
  }
  return {
    candidateId: candidate?.id ?? null,
    email: candidate?.email ?? email,
    fullName,
    isGuest: !candidate,
  };
}

const passportExtractedDataSchema = z.object({
  surname: z.string().max(255).nullable(),
  givenNames: z.string().max(255).nullable(),
  passportNumber: z.string().max(64).nullable(),
  nationality: z.string().max(100).nullable(),
  dateOfBirth: z.string().max(20).nullable(),
  expiryDate: z.string().max(20).nullable(),
  sex: z.string().max(10).nullable(),
  validForPrefill: z.boolean(),
});

type PassportExtractedData = z.infer<typeof passportExtractedDataSchema>;

function safeFileName(fileName: string) {
  const normalized = fileName.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g, "-");
  return normalized.slice(-120) || "passport-scan.jpg";
}

function hasValidImageSignature(buffer: Buffer, mimeType: string) {
  if (mimeType === "image/jpeg") return buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (mimeType === "image/png") return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mimeType === "image/webp") return buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  return false;
}

function buildRequestRef() {
  return `3M-FL-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`.slice(0, 32);
}

type FlightTimingData = Record<string, unknown>;

/** Priorité automatique : un vol passé ou sans date n'est jamais « urgent » (voir shared/flightUrgency.ts). */
export function getAutomaticFlightPriority(flightData: FlightTimingData) {
  return automaticFlightPriority(flightData);
}

function getFlightEmailSummary(flightData: FlightTimingData) {
  const airline = typeof flightData.airline === "object" && flightData.airline && typeof (flightData.airline as Record<string, unknown>).name === "string"
    ? (flightData.airline as Record<string, unknown>).name as string
    : "Compagnie à confirmer";
  const origin = typeof flightData.originCity === "string" ? flightData.originCity : typeof flightData.origin === "string" ? flightData.origin : "Départ";
  const destination = typeof flightData.destinationCity === "string" ? flightData.destinationCity : typeof flightData.destination === "string" ? flightData.destination : "Destination";
  const departure = typeof flightData.departureDate === "string" ? flightData.departureDate : "À confirmer";
  const returnFlight = flightData.returnFlight && typeof flightData.returnFlight === "object" ? flightData.returnFlight as Record<string, unknown> : null;
  const returnDeparture = returnFlight && typeof returnFlight.departureDate === "string" ? returnFlight.departureDate : null;
  const quoted = typeof flightData.quotedTotalPrice === "number" ? flightData.quotedTotalPrice : typeof flightData.totalPrice === "number" ? flightData.totalPrice : null;
  const currency = typeof flightData.currency === "string" ? flightData.currency : "XAF";
  return { airline, origin, destination, departure, returnDeparture, quotedTotalPrice: quoted, currency };
}

const LOYALTY_POINTS_PER_ISSUED_BOOKING = 100;

export function resolveLoyaltyTier(lifetimePoints: number) {
  if (lifetimePoints >= 3000) return "platinum" as const;
  if (lifetimePoints >= 1500) return "gold" as const;
  if (lifetimePoints >= 500) return "silver" as const;
  return "explorer" as const;
}

async function awardLoyaltyPointsForIssuedBooking(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  booking: typeof flightBookingRequests.$inferSelect,
  requestId: number,
) {
  if (!booking.candidateId) return { awarded: false, points: 0 };

  const [existingTransaction] = await db.select()
    .from(flightLoyaltyTransactions)
    .where(eq(flightLoyaltyTransactions.requestId, requestId))
    .limit(1);
  if (existingTransaction) return { awarded: false, points: 0 };

  await db.insert(flightLoyaltyTransactions).values({
    candidateId: booking.candidateId,
    requestId,
    points: LOYALTY_POINTS_PER_ISSUED_BOOKING,
    reason: `Billet émis et validé — ${booking.requestRef}`,
  });

  const [account] = await db.select()
    .from(flightLoyaltyAccounts)
    .where(eq(flightLoyaltyAccounts.candidateId, booking.candidateId))
    .limit(1);
  const lifetimePoints = (account?.lifetimePoints ?? 0) + LOYALTY_POINTS_PER_ISSUED_BOOKING;
  const tier = resolveLoyaltyTier(lifetimePoints);

  if (account) {
    await db.update(flightLoyaltyAccounts).set({
      availablePoints: account.availablePoints + LOYALTY_POINTS_PER_ISSUED_BOOKING,
      lifetimePoints,
      issuedBookings: account.issuedBookings + 1,
      tier,
    }).where(eq(flightLoyaltyAccounts.id, account.id));
  } else {
    await db.insert(flightLoyaltyAccounts).values({
      candidateId: booking.candidateId,
      availablePoints: LOYALTY_POINTS_PER_ISSUED_BOOKING,
      lifetimePoints,
      issuedBookings: 1,
      tier,
    });
  }

  return { awarded: true, points: LOYALTY_POINTS_PER_ISSUED_BOOKING, tier };
}

function assertAdminSession(sessionToken: string) {
  if (!sessionToken) throw new TRPCError({ code: "UNAUTHORIZED", message: "Session administrateur requise." });
  return requireValidAdminSession(sessionToken);
}

async function extractPassportData(imageUrl: string): Promise<PassportExtractedData> {
  const response = await invokeLLM({
    model: "gpt-5-mini",
    messages: [
      {
        role: "system",
        content:
          "You extract passport identity data conservatively. Read the machine readable zone and visible biographic page only. Never guess or complete missing values. Use null for anything unclear. Dates must be YYYY-MM-DD when confidently readable. This output is only a draft for user confirmation, never an official identity verification.",
      },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Extract surname, given names, passport number, nationality, date of birth, expiry date and sex. Set validForPrefill true only when the core fields are readable and internally consistent.",
          },
          { type: "image_url", image_url: { url: imageUrl, detail: "high" } },
        ] as any,
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "passport_prefill",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            surname: { type: ["string", "null"] },
            givenNames: { type: ["string", "null"] },
            passportNumber: { type: ["string", "null"] },
            nationality: { type: ["string", "null"] },
            dateOfBirth: { type: ["string", "null"] },
            expiryDate: { type: ["string", "null"] },
            sex: { type: ["string", "null"] },
            validForPrefill: { type: "boolean" },
          },
          required: ["surname", "givenNames", "passportNumber", "nationality", "dateOfBirth", "expiryDate", "sex", "validForPrefill"],
        },
      },
    },
  });

  const content = response.choices[0]?.message?.content;
  if (typeof content !== "string") throw new Error("Réponse OCR invalide.");
  return passportExtractedDataSchema.parse(JSON.parse(content));
}

export const flightBookingRouter = router({
  scanPassport: candidateProcedure
    .input(z.object({
      fileName: z.string().min(1).max(255),
      mimeType: z.enum(ALLOWED_MIME_TYPES),
      fileBase64: z.string().min(1000).max(9_000_000),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const buffer = Buffer.from(input.fileBase64, "base64");
      if (buffer.length < 20_000 || buffer.length > MAX_SCAN_BYTES || !hasValidImageSignature(buffer, input.mimeType)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Image de passeport invalide ou trop volumineuse. Utilisez JPG, PNG ou WebP (6 Mo maximum)." });
      }

      const fileName = safeFileName(input.fileName);
      const storage = await storagePut(`private/candidates/${ctx.candidate.id}/passport-scans/${fileName}`, buffer, input.mimeType);
      const inserted = await db.insert(passportScanRequests).values({
        candidateId: ctx.candidate.id,
        fileKey: storage.key,
        fileUrl: storage.url,
        fileName,
        mimeType: input.mimeType,
        scanStatus: "pending",
      });
      const scanId = Number((inserted as any)[0]?.insertId ?? 0);

      try {
        const signedUrl = await storageGetSignedUrl(storage.key);
        const readability = await analyzeDocumentReadability(signedUrl, "passport");
        if (readability.readabilityScore < 55) {
          await db.update(passportScanRequests).set({
            scanStatus: "failed",
            confidence: readability.confidence,
            issues: readability.issues,
          }).where(eq(passportScanRequests.id, scanId));
          return { success: false, scanId, message: "Le scan est trop flou ou incomplet. Veuillez reprendre la photo avec les quatre coins visibles.", readability, extractedData: null };
        }

        const extractedData = await extractPassportData(signedUrl);
        await db.update(passportScanRequests).set({
          scanStatus: "completed",
          confidence: Math.min(readability.confidence, extractedData.validForPrefill ? 96 : 60),
          issues: readability.issues,
          extractedData,
        }).where(eq(passportScanRequests.id, scanId));
        return { success: true, scanId, message: "Données extraites. Vérifiez chaque champ avant de continuer.", readability, extractedData };
      } catch (error) {
        console.error("[FlightBooking] passport scan failed", error);
        await db.update(passportScanRequests).set({
          scanStatus: "failed",
          confidence: 0,
          issues: ["Analyse temporairement indisponible. Aucun champ n'a été prérempli automatiquement."],
        }).where(eq(passportScanRequests.id, scanId));
        return { success: false, scanId, message: "Le scan n'a pas pu être analysé. Vous pouvez saisir les informations manuellement.", readability: null, extractedData: null };
      }
    }),

  getScan: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), scanId: z.number().int().positive() }))
    .query(async ({ input }) => {
      await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [scan] = await db.select().from(passportScanRequests).where(eq(passportScanRequests.id, input.scanId)).limit(1);
      if (!scan) throw new TRPCError({ code: "NOT_FOUND", message: "Scan de passeport introuvable." });
      const signedUrl = await storageGetSignedUrl(scan.fileKey);
      return { id: scan.id, signedUrl, fileName: scan.fileName, scanStatus: scan.scanStatus, confidence: scan.confidence, extractedData: scan.extractedData, issues: scan.issues };
    }),

  createRequest: publicProcedure
    .input(z.object({
      flightId: z.string().min(1).max(255),
      flightData: z.record(z.string(), z.unknown()),
      passengerData: z.array(z.record(z.string(), z.unknown())).min(1).max(9),
    }).superRefine((value, ctx) => {
      if (JSON.stringify(value).length > 120_000) ctx.addIssue({ code: "custom", message: "Données de réservation trop volumineuses." });
    }))
    .mutation(async ({ ctx, input: rawInput }) => {
      // Le montant confirmé n'est jamais accepté du navigateur : seul un conseiller le fixe.
      const input = { ...rawInput, flightData: withoutServerFareKeys(rawInput.flightData) };
      const firstPassengerEmail = input.passengerData[0]?.email;
      bookingRequestGuard.assertAllowed(ctx?.req as any, typeof firstPassengerEmail === "string" ? firstPassengerEmail : "");
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });

      const candidate = ctx.user
        ? await getOrCreateCandidateForPlatformUser(ctx.user)
        : await findCandidateFromAuthorizationHeader((ctx.req as any)?.headers?.authorization as string | undefined);
      const requester = resolveBookingRequester(input.passengerData[0] ?? {}, candidate ? { id: candidate.id, email: candidate.email } : null);
      const requestRef = buildRequestRef();
      const priority = getAutomaticFlightPriority(input.flightData);
      const flightSummary = getFlightEmailSummary(input.flightData);
      const inserted = await db.insert(flightBookingRequests).values({
        requestRef,
        candidateId: requester.candidateId,
        candidateEmail: requester.email,
        flightId: input.flightId,
        flightData: input.flightData,
        passengerData: input.passengerData,
        candidatePhone: extractCandidatePhone(input.passengerData),
        priority,
        status: "pending_review",
      });
      const requestId = Number((inserted as any)[0]?.insertId ?? 0);
      await db.insert(flightBookingRequestHistory).values({
        requestId,
        action: "created",
        changedBy: requester.email,
        oldValue: null,
        newValue: "pending_review",
        details: `${requester.isGuest ? "Demande de réservation invitée créée depuis le checkout en ligne." : "Demande de réservation créée depuis le checkout candidat."} Priorité automatique : ${priority}.`,
      });
      // Signalement du comptoir, pour qu'un agent effectue une VRAIE réservation (option) en attendant l'émission :
      // cloche de l'administration, puis e-mail détaillé avec liens WhatsApp (envoi WhatsApp automatique : compte Business requis).
      const deskAlertData = extractDeskAlertData({ requestRef, priority, flightData: input.flightData, passengerData: input.passengerData, requesterEmail: requester.email });
      await notifyAdmins({
        type: "new_contact_message",
        title: priority === "urgent" ? "URGENT — Nouvelle réservation de vol" : "Nouvelle réservation de vol",
        message: `${requester.fullName} — ${flightSummary.origin} → ${flightSummary.destination} — ${flightSummary.departure} — ${requestRef}`,
        relatedId: requestRef,
        targetAdminType: "accompagnement",
      });
      let notificationEmailSent = false;
      try {
        const siteUrl = (process.env.SITE_URL || "https://www.3mtravelagency.com").replace(/\/+$/, "");
        const deskAlert = buildDeskAlertEmail(deskAlertData, { adminUrl: `${siteUrl}/admin`, deskWhatsApp: resolveDeskWhatsApp(process.env) });
        await sendEmail({ to: resolveDeskRecipients(process.env).join(","), subject: deskAlert.subject, html: deskAlert.html });
        notificationEmailSent = true;
      } catch (error) {
        console.error("[FlightBooking] desk notification failed", error);
      }
      // Le client reçoit sa référence par e-mail (il la perdrait en fermant la fenêtre) ; un échec n'annule pas la demande.
      let confirmationEmailSent = false;
      try {
        const confirmation = buildBookingConfirmationEmail({
          requestRef,
          fullName: requester.fullName,
          origin: flightSummary.origin,
          destination: flightSummary.destination,
          airline: flightSummary.airline,
          departure: flightSummary.departure,
          returnDeparture: flightSummary.returnDeparture,
          quotedTotalPrice: flightSummary.quotedTotalPrice,
          currency: flightSummary.currency,
          outbound: input.flightData as Record<string, unknown>,
          inbound: input.flightData.returnFlight && typeof input.flightData.returnFlight === "object" ? input.flightData.returnFlight as Record<string, unknown> : null,
          cabin: typeof input.flightData.cabinClass === "string" ? input.flightData.cabinClass : null,
          travelers: deskAlertData.travelers,
        });
        await sendEmail({ to: requester.email, subject: confirmation.subject, html: confirmation.html });
        confirmationEmailSent = true;
      } catch (error) {
        console.error("[FlightBooking] customer confirmation failed", error);
      }
      await sendFlightWhatsApp(db, { requestRef, candidateEmail: requester.email, candidatePhone: extractCandidatePhone(input.passengerData) }, { type: "received", route: `${flightSummary.origin} → ${flightSummary.destination}` }, { triggeredBy: requester.email });
      return { success: true, requestId, requestRef, status: "pending_review" as const, priority, notificationEmailSent, confirmationEmailSent, requiresAccountActivation: requester.isGuest };
    }),

  getMyRequests: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    return db.select({
      id: flightBookingRequests.id,
      requestRef: flightBookingRequests.requestRef,
      flightId: flightBookingRequests.flightId,
      flightData: flightBookingRequests.flightData,
      status: flightBookingRequests.status,
      clientValidated: flightBookingRequests.clientValidated,
      paymentMethod: flightBookingRequests.paymentMethod,
      paymentTransactionId: flightBookingRequests.paymentTransactionId,
      onlinePaymentStatus: flightBookingRequests.onlinePaymentStatus,
      onlinePaymentAmount: flightBookingRequests.onlinePaymentAmount,
      assignedAgentEmail: flightBookingRequests.assignedAgentEmail,
      agentNotes: flightBookingRequests.agentNotes,
      pnrReference: flightBookingRequests.pnrReference,
      issuedPdfUrl: flightBookingRequests.issuedPdfUrl,
      pnrViewedAt: flightBookingRequests.pnrViewedAt,
      pnrDownloadedAt: flightBookingRequests.pnrDownloadedAt,
      createdAt: flightBookingRequests.createdAt,
      updatedAt: flightBookingRequests.updatedAt,
    }).from(flightBookingRequests)
      .where(eq(flightBookingRequests.candidateId, ctx.candidate.id))
      .orderBy(desc(flightBookingRequests.createdAt))
      .limit(50);
  }),

  getMyLoyalty: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    const [account] = await db.select().from(flightLoyaltyAccounts)
      .where(eq(flightLoyaltyAccounts.candidateId, ctx.candidate.id)).limit(1);
    const transactions = await db.select().from(flightLoyaltyTransactions)
      .where(eq(flightLoyaltyTransactions.candidateId, ctx.candidate.id))
      .orderBy(desc(flightLoyaltyTransactions.createdAt)).limit(6);
    return {
      account: account ?? {
        availablePoints: 0,
        lifetimePoints: 0,
        issuedBookings: 0,
        tier: "explorer" as const,
      },
      transactions,
      nextTier: account?.tier === "explorer" ? "silver" : account?.tier === "silver" ? "gold" : account?.tier === "gold" ? "platinum" : null,
      nextTierAt: account?.tier === "explorer" ? 500 : account?.tier === "silver" ? 1500 : account?.tier === "gold" ? 3000 : null,
    };
  }),

  exportMyLoyaltyStatementPdf: candidateProcedure.mutation(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });

    const [account] = await db.select().from(flightLoyaltyAccounts)
      .where(eq(flightLoyaltyAccounts.candidateId, ctx.candidate.id)).limit(1);
    const transactions = await db.select().from(flightLoyaltyTransactions)
      .where(eq(flightLoyaltyTransactions.candidateId, ctx.candidate.id))
      .orderBy(flightLoyaltyTransactions.createdAt)
      .limit(500);

    const availablePoints = account?.availablePoints ?? 0;
    const lifetimePoints = account?.lifetimePoints ?? 0;
    const issuedBookings = account?.issuedBookings ?? 0;
    const tier = account?.tier ?? "explorer";
    const exportedAt = new Date();

    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const logo = await loadBrandLogo();
    const letterhead: LetterheadOptions = {
      logoDataUri: logo?.dataUri,
      logoFormat: logo?.format,
      documentKind: "Relevé détaillé 3M Rewards",
      dateLabel: exportedAt.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Douala" }),
    };
    const layout = letterheadLayout(letterhead);
    const top = layout.firstPageTop + 2;

    doc.setTextColor(23, 55, 94);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("Synthèse du compte", layout.marginLeft, top);
    doc.setTextColor(31, 41, 55);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`Niveau : ${tier}`, layout.marginLeft, top + 8);
    doc.text(`Solde disponible : ${availablePoints.toLocaleString("fr-FR")} points`, layout.marginLeft, top + 15);
    doc.text(`Points cumulés : ${lifetimePoints.toLocaleString("fr-FR")}`, layout.marginLeft, top + 22);
    doc.text(`Billets émis : ${issuedBookings.toLocaleString("fr-FR")}`, 115, top + 8);
    doc.text(`Transactions enregistrées : ${transactions.length.toLocaleString("fr-FR")}`, 115, top + 15);
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text("Les points sont crédités après l’émission humaine et validée d’un billet. Les conditions du programme restent applicables.", layout.marginLeft, top + 30, { maxWidth: layout.contentWidth });

    (doc as any).autoTable({
      startY: top + 38,
      margin: { left: layout.marginLeft, right: 210 - layout.marginRight, top: layout.nextPageTop, bottom: 297 - layout.contentBottom },
      head: [["Date", "Référence", "Nature", "Points", "Motif"]],
      body: transactions.length
        ? transactions.map((transaction) => [
            new Date(transaction.createdAt).toLocaleDateString("fr-FR"),
            `#${transaction.requestId}`,
            transaction.points >= 0 ? "Gain" : "Utilisation",
            `${transaction.points >= 0 ? "+" : ""}${transaction.points.toLocaleString("fr-FR")}`,
            transaction.reason,
          ])
        : [["—", "—", "—", "0", "Aucune transaction de fidélité enregistrée."]],
      styles: { fontSize: 8, cellPadding: 2.7 },
      headStyles: { fillColor: [23, 55, 94], textColor: [255, 255, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: { 0: { cellWidth: 27 }, 1: { cellWidth: 23 }, 2: { cellWidth: 26 }, 3: { cellWidth: 25 }, 4: { cellWidth: 79 } },
    });
    {
      const finalY = (doc as any).lastAutoTable?.finalY ?? top + 38;
      let noteY = finalY + 8;
      if (noteY > layout.contentBottom) { doc.addPage(); noteY = layout.nextPageTop; }
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text("Relevé personnel 3M Rewards — à conserver pour votre suivi de voyage.", layout.marginLeft, noteY);
    }
    applyLetterhead(doc, letterhead);

    const pdfBuffer = Buffer.from(doc.output("arraybuffer"));
    const { url } = await storagePut(
      `loyalty-statements/${ctx.candidate.id}/3m-rewards-${exportedAt.toISOString().slice(0, 10)}-${Date.now()}.pdf`,
      pdfBuffer,
      "application/pdf",
    );

    console.info("[3M Rewards] Relevé PDF généré", { candidateId: ctx.candidate.id, transactionCount: transactions.length });
    return { success: true, statementUrl: url };
  }),

  getMyPartnerQuotes: candidateProcedure
    .input(z.object({ requestId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [booking] = await db.select().from(flightBookingRequests)
        .where(and(eq(flightBookingRequests.id, input.requestId), eq(flightBookingRequests.candidateId, ctx.candidate.id)))
        .limit(1);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "Réservation introuvable." });
      return db.select().from(flightPartnerQuotes)
        .where(and(eq(flightPartnerQuotes.requestId, input.requestId), eq(flightPartnerQuotes.isActive, true)))
        .orderBy(flightPartnerQuotes.quotedAmountXaf)
        .limit(20);
    }),

  getQueueSummary: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1) }))
    .query(async ({ input }) => {
      await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      // Les demandes marquées « Test » ne comptent pas : compteurs du menu et de la file.
      const testIds = await readFlightTestIds(db);
      const rows = await db.select({ status: flightBookingRequests.status, total: count() }).from(flightBookingRequests)
        .where(testIds.length ? notInArray(flightBookingRequests.id, testIds) : undefined).groupBy(flightBookingRequests.status);
      const summary: Record<string, number> = {};
      for (const row of rows) summary[row.status] = Number(row.total);
      // Nombre de demandes de test, à part : jamais additionné aux statuts.
      summary.__tests = testIds.length;
      return summary;
    }),

  getQueue: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1),
      status: z.enum(["ALL", ...requestStatus]).default("ALL"),
      priority: z.enum(["ALL", ...requestPriority]).default("ALL"),
      limit: z.number().int().min(1).max(100).default(25),
      offset: z.number().int().min(0).default(0),
    }))
    .query(async ({ input }) => {
      await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const conditions = [
        input.status === "ALL" ? undefined : eq(flightBookingRequests.status, input.status),
        input.priority === "ALL" ? undefined : eq(flightBookingRequests.priority, input.priority),
      ].filter(Boolean) as ReturnType<typeof eq>[];
      const condition = conditions.length ? and(...conditions) : undefined;
      const requests = await db.select().from(flightBookingRequests).where(condition).orderBy(desc(flightBookingRequests.createdAt)).limit(input.limit).offset(input.offset);
      const [{ total }] = await db.select({ total: count() }).from(flightBookingRequests).where(condition);
      const testIds = new Set(await readFlightTestIds(db));
      return { requests: requests.map((request) => ({ ...request, isTest: testIds.has(request.id) })), total: Number(total), limit: input.limit, offset: input.offset };
    }),

  /** Marque (ou démarque) une demande comme TEST : jamais supprimée, mais exclue des compteurs, de l'urgence et des relances. */
  setTestFlag: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), requestId: z.number().int().positive(), isTest: z.boolean() }))
    .mutation(async ({ input }) => {
      const admin = await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [request] = await db.select({ id: flightBookingRequests.id }).from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "Demande de vol introuvable." });
      await setFlightTest(db, input.requestId, input.isTest, (admin as { email?: string } | undefined)?.email || "administrateur");
      return { success: true, isTest: input.isTest };
    }),

  getRequest: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), requestId: z.number().int().positive() }))
    .query(async ({ input }) => {
      await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [request] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "Demande de vol introuvable." });
      const history = await db.select().from(flightBookingRequestHistory).where(eq(flightBookingRequestHistory.requestId, input.requestId)).orderBy(desc(flightBookingRequestHistory.createdAt)).limit(200);
      return { request, history };
    }),

  listPartnerQuotes: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), requestId: z.number().int().positive() }))
    .query(async ({ input }) => {
      await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      return db.select().from(flightPartnerQuotes)
        .where(eq(flightPartnerQuotes.requestId, input.requestId))
        .orderBy(desc(flightPartnerQuotes.verifiedAt))
        .limit(50);
    }),

  addPartnerQuote: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1),
      requestId: z.number().int().positive(),
      partnerName: z.string().trim().min(2).max(160),
      quotedAmountXaf: z.number().int().positive(),
      currency: z.string().trim().min(3).max(8).default("XAF"),
      fareDetails: z.string().trim().max(2000).optional(),
      baggageDetails: z.string().trim().max(1000).optional(),
      terms: z.string().trim().max(2000).optional(),
      sourceReference: z.string().trim().min(2).max(255),
    }))
    .mutation(async ({ input }) => {
      const admin = await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [booking] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "Réservation introuvable." });
      const [created] = await db.insert(flightPartnerQuotes).values({
        requestId: input.requestId,
        partnerName: input.partnerName,
        quotedAmountXaf: input.quotedAmountXaf,
        currency: input.currency.toUpperCase(),
        fareDetails: input.fareDetails || null,
        baggageDetails: input.baggageDetails || null,
        terms: input.terms || null,
        sourceReference: input.sourceReference,
        verifiedBy: admin.email,
      });
      await db.insert(flightBookingRequestHistory).values({
        requestId: input.requestId,
        action: "partner_quote_verified",
        changedBy: admin.email,
        oldValue: null,
        newValue: String((created as any).insertId ?? ""),
        details: `Devis partenaire vérifié : ${input.partnerName} — ${input.quotedAmountXaf.toLocaleString("fr-FR")} ${input.currency.toUpperCase()} — Source: ${input.sourceReference}`,
      });
      return { success: true };
    }),

  assignRequest: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), requestId: z.number().int().positive(), assignedAgentEmail: z.string().email().max(320) }))
    .mutation(async ({ input }) => {
      const admin = await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Demande de vol introuvable." });
      await db.update(flightBookingRequests).set({ assignedAgentEmail: input.assignedAgentEmail, status: "assigned" }).where(eq(flightBookingRequests.id, input.requestId));
      await db.insert(flightBookingRequestHistory).values({ requestId: input.requestId, action: "assigned", changedBy: admin.email, oldValue: existing.assignedAgentEmail, newValue: input.assignedAgentEmail, details: "Demande affectée à un agent." });
      let notificationEmailSent = false;
      try {
        const flightSummary = getFlightEmailSummary((existing.flightData ?? {}) as FlightTimingData);
        await sendEmail({
          to: input.assignedAgentEmail,
          subject: `[3M TRAVEL AGENCY] Réservation ${existing.requestRef} affectée à votre file`,
          html: `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;padding:24px;color:#172554"><h2 style="margin-top:0;color:#1d4ed8">Nouvelle réservation affectée</h2><p>La demande <strong>${esc(existing.requestRef)}</strong> vous a été affectée.</p><p><strong>Client :</strong> ${esc(existing.candidateEmail)}<br/><strong>Trajet :</strong> ${esc(flightSummary.origin)} → ${esc(flightSummary.destination)}<br/><strong>Compagnie :</strong> ${esc(flightSummary.airline)}<br/><strong>Départ :</strong> ${esc(flightSummary.departure)}<br/><strong>Priorité :</strong> ${esc(String(existing.priority))}</p><p>Connectez-vous au tableau de bord pour mettre à jour le statut et ajouter vos notes internes.</p></div>`,
        });
        notificationEmailSent = true;
      } catch (error) {
        console.error("[FlightBooking] assigned advisor notification failed", error);
      }
      return { success: true, notificationEmailSent };
    }),

  updateStatus: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), requestId: z.number().int().positive(), status: z.enum(requestStatus), details: z.string().max(4000).optional(), fareWaiverReason: z.string().trim().max(500).optional() }))
    .mutation(async ({ input }) => {
      const admin = await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Demande de vol introuvable." });
      if (existing.status === input.status) return { success: true, unchanged: true, notificationEmailSent: false };
      const refusedChange = refuseStatusChange(existing.status, input.status);
      if (refusedChange) throw new TRPCError({ code: "BAD_REQUEST", message: refusedChange });
      // Demander un règlement suppose un tarif relevé récemment (ou une dérogation motivée, journalisée).
      const askingForPayment = input.status === "revalidated" || input.status === "awaiting_payment";
      const fareProblem = askingForPayment ? await fareRefusal(db, existing, new Date(), input.fareWaiverReason) : null;
      if (fareProblem) throw new TRPCError({ code: "BAD_REQUEST", message: fareProblem });
      const waiverNote = askingForPayment && input.fareWaiverReason?.trim() ? `Dérogation au contrôle du tarif : ${input.fareWaiverReason.trim()}` : null;
      // Demander un règlement fige le montant : celui saisi par le conseiller, sinon le tarif relevé (relu juste au-dessus).
      const payable = askingForPayment ? payableTotalOf(existing.flightData) : null;
      const freezeFare = payable !== null && confirmedTotalOf(existing.flightData) === null;
      await db.update(flightBookingRequests).set({ status: input.status, agentNotes: input.details ?? existing.agentNotes, ...(freezeFare ? { flightData: withConfirmedTotal(existing.flightData, payable, new Date()) } : {}) }).where(eq(flightBookingRequests.id, input.requestId));
      await db.insert(flightBookingRequestHistory).values({ requestId: input.requestId, action: "status_changed", changedBy: admin.email, oldValue: existing.status, newValue: input.status, details: [input.details, waiverNote].filter(Boolean).join("\n") || null });
      let notificationEmailSent = false;
      try {
        const flightSummary = getFlightEmailSummary((existing.flightData ?? {}) as FlightTimingData);
        await sendEmail({
          to: existing.candidateEmail,
          subject: `[3M TRAVEL AGENCY] Mise à jour de votre réservation ${existing.requestRef}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;padding:24px;color:#172554"><h2 style="margin-top:0;color:#1d4ed8">Votre réservation a été mise à jour</h2><p>Bonjour,</p><p>Le statut de votre réservation <strong>${esc(existing.requestRef)}</strong> a évolué.</p><div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:16px"><p style="margin:0 0 8px"><strong>Nouveau statut :</strong> ${esc(customerStatusLabels[input.status])}</p><p style="margin:0"><strong>Trajet :</strong> ${esc(flightSummary.origin)} → ${esc(flightSummary.destination)}<br/><strong>Départ :</strong> ${esc(flightSummary.departure)}</p></div>${input.details ? `<p style="margin-top:18px"><strong>Information de l’agence :</strong><br/>${esc(input.details).replace(/\n/g, "<br/>")}</p>` : ""}${paymentHintHtml(input.status, process.env.SITE_URL || "https://www.3mtravelagency.com", existing.requestRef, payable)}<p style="margin-top:18px">Vous pouvez consulter le suivi de votre dossier dans votre espace client ou répondre à l’agence si une information complémentaire est nécessaire.</p><p>Cordialement,<br/><strong>3M TRAVEL AGENCY</strong></p></div>`,
        });
        notificationEmailSent = true;
      } catch (error) {
        console.error("[FlightBooking] customer status notification failed", error);
      }
      return { success: true, notificationEmailSent };
    }),

  listReservationPayments: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1) }))
    .query(async ({ input }) => {
      await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const rows = await db.select().from(flightBookingRequests).orderBy(desc(flightBookingRequests.createdAt)).limit(500);
      return rows;
    }),

  sendPaymentReceiptEmail: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), requestId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const admin = await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Réservation introuvable." });

      await sendEmail({
        to: existing.candidateEmail,
        subject: `[3M TRAVEL AGENCY] Reçu de paiement et quittance - Dossier ${existing.requestRef}`,
        html: `
          <div style="font-family: Arial, sans-serif; padding: 20px; color: #1e293b; max-width: 600px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 8px;">
            <h2 style="color: #071a36; margin-top: 0;">Quittance de Paiement Validée</h2>
            <p>Bonjour,</p>
            <p>Nous vous confirmons la validation de votre règlement pour la réservation <strong>${esc(existing.requestRef)}</strong>.</p>
            <div style="background: #f8fafc; padding: 15px; border-radius: 6px; margin: 20px 0; border: 1px solid #e2e8f0;">
              <p style="margin: 0 0 8px 0;"><strong>Mode de paiement :</strong> ${existing.paymentMethod === 'orange_money' ? 'Orange Money' : 'Guichet Agence'}</p>
              <p style="margin: 0 0 8px 0;"><strong>ID de transaction :</strong> <span style="font-family: monospace; font-weight: bold;">${esc(existing.paymentTransactionId || 'N/A')}</span></p>
              <p style="margin: 0;"><strong>Statut :</strong> Paiement validé et vérifié par l'agence</p>
            </div>
            <p>Cordialement,<br/><strong>L'équipe 3M TRAVEL AGENCY</strong></p>
          </div>
        `,
      });

      await db.insert(flightBookingRequestHistory).values({
        requestId: input.requestId,
        action: "payment_receipt_emailed",
        changedBy: admin.email,
        oldValue: existing.status,
        newValue: existing.status,
        details: "Reçu de paiement et quittance envoyés par e-mail au client.",
      });

      return { success: true };
    }),

  updatePriority: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), requestId: z.number().int().positive(), priority: z.enum(requestPriority) }))
    .mutation(async ({ input }) => {
      const admin = await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Demande de vol introuvable." });
      await db.update(flightBookingRequests).set({ priority: input.priority }).where(eq(flightBookingRequests.id, input.requestId));
      await db.insert(flightBookingRequestHistory).values({ requestId: input.requestId, action: "priority_changed", changedBy: admin.email, oldValue: existing.priority, newValue: input.priority, details: "Priorité opérationnelle modifiée par un agent." });
      return { success: true, priority: input.priority };
    }),

  addNote: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), requestId: z.number().int().positive(), note: z.string().min(1).max(4000) }))
    .mutation(async ({ input }) => {
      const admin = await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Demande de vol introuvable." });
      await db.update(flightBookingRequests).set({ agentNotes: input.note }).where(eq(flightBookingRequests.id, input.requestId));
      await db.insert(flightBookingRequestHistory).values({ requestId: input.requestId, action: "note_added", changedBy: admin.email, oldValue: existing.agentNotes, newValue: input.note, details: "Note interne ajoutée par un agent." });
      return { success: true };
    }),

  updateIssuanceChecklist: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), requestId: z.number().int().positive(), key: z.enum(issuanceCheckKeys), checked: z.boolean() }))
    .mutation(async ({ input }) => {
      const admin = await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Réservation introuvable." });
      const current = existing.issuanceChecklist && typeof existing.issuanceChecklist === "object" ? existing.issuanceChecklist as Record<string, boolean> : {};
      const issuanceChecklist = { ...current, [input.key]: input.checked };
      await db.update(flightBookingRequests).set({ issuanceChecklist }).where(eq(flightBookingRequests.id, input.requestId));
      await db.insert(flightBookingRequestHistory).values({ requestId: input.requestId, action: "issuance_check_updated", changedBy: admin.email, oldValue: String(Boolean(current[input.key])), newValue: String(input.checked), details: `Contrôle d'émission ${input.key} ${input.checked ? "validé" : "retiré"}.` });
      return { success: true, issuanceChecklist };
    }),

  clientValidate: candidateProcedure
    .input(z.object({ requestId: z.number().int().positive(), paymentMethod: z.enum(["agency", "orange_money"]), paymentTransactionId: z.string().trim().min(3).max(120) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(and(eq(flightBookingRequests.id, input.requestId), eq(flightBookingRequests.candidateId, ctx.candidate.id))).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Réservation introuvable." });
      // Sans ce contrôle, un client pouvait rouvrir une réservation déjà émise ou annulée (statut « en attente de paiement »).
      if (existing.status === "issued" || existing.status === "cancelled") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Cette réservation est terminée (billet émis ou demande annulée) : elle ne peut plus être validée." });
      }
      // Déclarer un paiement avant la confirmation du tarif, ou après un paiement en ligne reçu, ferait encaisser à tort ou deux fois.
      const closed = existing.clientValidated ? null : onlinePaymentClosedReason(existing);
      if (closed) throw new TRPCError({ code: "BAD_REQUEST", message: closed });
      await db.update(flightBookingRequests).set({
        clientValidated: true,
        paymentMethod: input.paymentMethod,
        paymentTransactionId: input.paymentTransactionId,
        status: "awaiting_payment",
      }).where(eq(flightBookingRequests.id, input.requestId));
      await db.insert(flightBookingRequestHistory).values({
        requestId: input.requestId,
        action: "client_validated",
        changedBy: ctx.candidate.email,
        oldValue: existing.status,
        newValue: "awaiting_payment",
        details: `Client a validé la réservation. Mode: ${input.paymentMethod}, ID Transaction: ${input.paymentTransactionId}`,
      });
      await notifyAdmins({
        type: "payment_received",
        title: "Paiement déclaré à vérifier",
        message: `${existing.requestRef} — ${input.paymentMethod} — ${input.paymentTransactionId}`,
        relatedId: existing.requestRef,
        targetAdminType: "accompagnement",
      });
      let deskNotified = false;
      try {
        const siteUrl = (process.env.SITE_URL || "https://www.3mtravelagency.com").replace(/\/+$/, "");
        const alert = buildPaymentDeclaredAlert({ requestRef: existing.requestRef, clientEmail: ctx.candidate.email, method: input.paymentMethod, transactionId: input.paymentTransactionId, adminUrl: `${siteUrl}/admin` });
        await sendEmail({ to: resolveDeskRecipients(process.env).join(","), subject: alert.subject, html: alert.html });
        deskNotified = true;
      } catch (error) {
        console.error("[FlightBooking] payment declaration desk alert failed", error);
      }
      return { success: true, deskNotified };
    }),

  adminValidatePayment: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), requestId: z.number().int().positive(), approved: z.boolean() }))
    .mutation(async ({ input }) => {
      const admin = await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Réservation introuvable." });
      const refusedDecision = refusePaymentDecision(existing.status);
      if (refusedDecision) throw new TRPCError({ code: "BAD_REQUEST", message: refusedDecision });
      const newStatus = input.approved ? "revalidated" : "pending_review";
      await db.update(flightBookingRequests).set({
        clientValidated: input.approved,
        status: newStatus,
      }).where(eq(flightBookingRequests.id, input.requestId));
      await db.insert(flightBookingRequestHistory).values({
        requestId: input.requestId,
        action: input.approved ? "payment_approved" : "payment_rejected",
        changedBy: admin.email,
        oldValue: existing.status,
        newValue: newStatus,
        details: input.approved ? "Paiement validé par l'administrateur." : "Paiement rejeté par l'administrateur.",
      });
      let notificationEmailSent = false;
      try {
        const decision = buildPaymentDecisionEmail({ requestRef: existing.requestRef, approved: input.approved, siteUrl: process.env.SITE_URL || "https://www.3mtravelagency.com", whatsappDisplay: "+237 6 94 29 28 43" });
        await sendEmail({ to: existing.candidateEmail, subject: decision.subject, html: decision.html });
        notificationEmailSent = true;
      } catch (error) {
        console.error("[FlightBooking] payment decision notification failed", error);
      }
      return { success: true, notificationEmailSent };
    }),

  updatePnrAndIssuedPdf: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), requestId: z.number().int().positive(), pnrReference: z.string().trim().min(2).max(120), issuedPdfUrl: z.string().url().optional(), advisorInitials: z.string().trim().min(1).max(10) }))
    .mutation(async ({ input }) => {
      const admin = await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Réservation introuvable." });
      const allChecked = hasCompleteIssuanceChecklist(existing.issuanceChecklist);
      if (!allChecked) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Émission impossible : tous les points de la checklist de contrôle avant émission doivent être validés." });
      }
      const travelerProblem = existing.status === "cancelled" ? null : travelerRefusal(existing, new Date());
      if (travelerProblem) throw new TRPCError({ code: "BAD_REQUEST", message: travelerProblem });
      const pnrProblem = pnrReferenceRefusal(input.pnrReference);
      if (pnrProblem) throw new TRPCError({ code: "BAD_REQUEST", message: pnrProblem });
      if (existing.status === "cancelled") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Cette réservation est annulée : aucun billet ne peut être émis. Rouvrez d'abord la demande." });
      }
      await db.update(flightBookingRequests).set({
        pnrReference: input.pnrReference,
        issuedPdfUrl: input.issuedPdfUrl || existing.issuedPdfUrl,
        status: "issued",
      }).where(eq(flightBookingRequests.id, input.requestId));
      await db.insert(flightBookingRequestHistory).values({
        requestId: input.requestId,
        action: "pnr_issued",
        changedBy: admin.email,
        oldValue: existing.status,
        newValue: "issued",
        details: `PNR / référence GDS émis par l'agent ${admin.email} (Initiales conseiller: ${input.advisorInitials.toUpperCase()}): ${input.pnrReference}${existing.pnrReference && existing.pnrReference !== input.pnrReference ? ` (remplace ${existing.pnrReference})` : ""}`,
      });
      const loyalty = await awardLoyaltyPointsForIssuedBooking(db, existing, input.requestId);

      // Envoi automatique de la confirmation PDF par e-mail au client
      try {
        const clientEmail = existing.candidateEmail;
        const pdfLink = input.issuedPdfUrl || existing.issuedPdfUrl;
        const issuedFlight = (existing.flightData && typeof existing.flightData === "object" ? existing.flightData : {}) as Record<string, unknown>;
        const issuedPassenger = (Array.isArray(existing.passengerData) ? existing.passengerData[0] : null) as Record<string, unknown> | null;
        const issuedName = typeof issuedPassenger?.fullName === "string" ? issuedPassenger.fullName.replace(/[\r\n\t]+/g, " ").trim().slice(0, 120) : "";
        const issuedLegs = renderFlightLegsHtml({
          outbound: issuedFlight,
          inbound: issuedFlight.returnFlight && typeof issuedFlight.returnFlight === "object" ? issuedFlight.returnFlight as Record<string, unknown> : null,
          cabin: typeof issuedFlight.cabinClass === "string" ? issuedFlight.cabinClass : null,
          travelers: typeof issuedPassenger?.travelers === "number" ? issuedPassenger.travelers : null,
        });
        if (clientEmail) {
          await sendEmail({
            to: clientEmail,
            subject: `[3M TRAVEL AGENCY] Confirmation de votre billet et reçu PNR - ${existing.requestRef}`,
            attachments: sheetAttachments(existing, input.pnrReference),
            html: `
              <div style="font-family: Arial, sans-serif; color: #1E293B; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #E2E8F0; border-radius: 8px;">
                <div style="background: #071a36; color: #ffffff; padding: 16px 20px; border-radius: 6px 6px 0 0; text-align: center;">
                  <h2 style="margin: 0; font-size: 20px;">3M TRAVEL AGENCY</h2>
                  <p style="margin: 4px 0 0 0; font-size: 12px; opacity: 0.9;">Confirmation Officielle de Réservation & PNR</p>
                </div>
                <div style="padding: 24px 20px;">
                  <p>Bonjour${issuedName ? ` ${esc(issuedName)}` : ""},</p>
                  <p>Votre réservation de vol a été validée et émise par notre service de billetterie. Vous trouverez ci-dessous votre référence de réservation officielle :</p>
                  <div style="background: #F8FAFC; border-left: 4px solid #10B981; padding: 12px 16px; margin: 16px 0; border-radius: 4px;">
                    <p style="margin: 0; font-size: 14px;"><strong>Référence Dossier :</strong> ${esc(existing.requestRef)}</p>
                    <p style="margin: 6px 0 0 0; font-size: 14px;"><strong>Référence PNR / GDS :</strong> <span style="font-family: monospace; color: #059669; font-weight: bold; font-size: 16px;">${esc(input.pnrReference)}</span></p>
                    
                  </div>
                  ${issuedLegs}
                  ${pdfLink ? `<p style="text-align: center; margin: 24px 0;"><a href="${pdfLink}" style="background: #059669; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold; display: inline-block;">📥 Télécharger votre Billet / Confirmation PDF</a></p>` : ''}
                  <p>Vous pouvez également retrouver ce document et gérer vos options de voyage à tout moment depuis votre <a href="https://www.3mtravelagency.com/mon-espace" style="color: #2563EB; text-decoration: underline;">Espace Client 3M</a>.</p>
                  <p style="margin-top: 24px; font-size: 13px; color: #64748B;">Cordialement,<br><strong>L'équipe Billetterie & Mobilité - 3M TRAVEL AGENCY</strong><br><a href="mailto:hello@3mtravelagency.com" style="color: #2563EB;">hello@3mtravelagency.com</a></p>
                </div>
                <div style="background: #F1F5F9; padding: 12px 20px; text-align: center; font-size: 11px; color: #64748B; border-radius: 0 0 6px 6px;">
                  Ceci est un message automatisé officiel. Merci de ne pas y répondre directement.
                </div>
              </div>
            `,
          });
        }
      } catch (err) {
        console.error("[Email Notification Error] Échec de l'envoi de la confirmation PNR par e-mail:", err);
      }

      await sendFlightWhatsApp(db, existing, { type: "issued", route: issuedRoute(existing.flightData) }, { triggeredBy: admin.email });
      return { success: true, loyalty };
    }),

  generatePaymentReceiptPdf: publicProcedure
    .input(z.object({ requestId: z.number().int().positive(), candidateEmail: z.string().email().max(320) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Réservation introuvable." });
      if (existing.candidateEmail.toLowerCase() !== input.candidateEmail.toLowerCase()) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Accès non autorisé à ce reçu." });
      }

      // Génération d'une quittance au format texte / HTML stockée en S3 ou renvoyée en URL data/signed
      const receiptContent = `QUITTANCE DE PAIEMENT - 3M TRAVEL AGENCY\nRéférence: ${existing.requestRef}\nClient: ${existing.candidateEmail}\nMode de Paiement: ${existing.paymentMethod === 'orange_money' ? 'Orange Money' : 'Guichet Agence'}\nID de Transaction: ${existing.paymentTransactionId || 'N/A'}\nStatut: ${existing.clientValidated ? 'Validé' : 'En attente'}\nDate: ${existing.createdAt.toISOString()}`;
      const buffer = Buffer.from(receiptContent, "utf-8");
      const { url } = await storagePut(`receipts/${existing.requestRef}-${Date.now()}.txt`, buffer, "text/plain");

      return { success: true, receiptUrl: url, reference: existing.requestRef };
    }),

  adminUploadPnrDocument: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1),
      requestId: z.number().int().positive(),
      pnrReference: z.string().trim().min(1).max(64),
      fileBase64: z.string().min(1),
      fileName: z.string().min(1).max(255),
      advisorInitials: z.string().trim().min(1).max(10),
    }))
    .mutation(async ({ input }) => {
      const admin = await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Réservation introuvable." });

      const allChecked = hasCompleteIssuanceChecklist(existing.issuanceChecklist);
      if (!allChecked) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Émission impossible : tous les points de la checklist de contrôle avant émission doivent être validés." });
      }
      const travelerProblem = existing.status === "cancelled" ? null : travelerRefusal(existing, new Date());
      if (travelerProblem) throw new TRPCError({ code: "BAD_REQUEST", message: travelerProblem });
      const pnrProblem = pnrReferenceRefusal(input.pnrReference);
      if (pnrProblem) throw new TRPCError({ code: "BAD_REQUEST", message: pnrProblem });

      const buffer = Buffer.from(input.fileBase64, "base64");
      if (buffer.length > 8 * 1024 * 1024) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Le fichier PNR dépasse la taille maximale autorisée (8 Mo)." });
      }
      if (!input.fileName.toLowerCase().endsWith(".pdf")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Le document PNR final doit être au format PDF." });
      }

      const { url } = await storagePut(`pnr-documents/${existing.requestRef}-${Date.now()}-${input.fileName}`, buffer, "application/pdf");

      if (existing.status === "cancelled") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Cette réservation est annulée : aucun billet ne peut être émis. Rouvrez d'abord la demande." });
      }
      await db.update(flightBookingRequests).set({
        pnrReference: input.pnrReference,
        issuedPdfUrl: url,
        status: "issued",
      }).where(eq(flightBookingRequests.id, input.requestId));

      await db.insert(flightBookingRequestHistory).values({
        requestId: input.requestId,
        action: "pnr_document_uploaded",
        changedBy: admin.email,
        oldValue: existing.status,
        newValue: "issued",
        details: `Document PNR final téléversé et émis par l'agent ${admin.email} (Initiales conseiller: ${input.advisorInitials.toUpperCase()}): ${input.fileName} (Ref: ${input.pnrReference})`,
      });

      const loyalty = await awardLoyaltyPointsForIssuedBooking(db, existing, input.requestId);
      const clientSpaceReady = true;
      let emailNotificationDispatched = false;

      // Envoi synchrone de l'e-mail de notification au client avec le lien du PNR
      try {
        await sendEmail({
          to: existing.candidateEmail,
          subject: `[3M TRAVEL AGENCY] Votre document PNR final est disponible - Dossier ${existing.requestRef}`,
          attachments: sheetAttachments(existing, input.pnrReference),
          html: `
            <div style="font-family: Arial, sans-serif; padding: 20px; color: #1e293b; max-width: 600px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 8px;">
              <h2 style="color: #071a36; margin-top: 0;">Votre réservation de voyage est confirmée !</h2>
              <p>Bonjour,</p>
              <p>Votre document PNR final pour la référence de dossier <strong>${esc(existing.requestRef)}</strong> vient d'être émis et validé par notre agence.</p>
              <div style="background: #f1f5f9; padding: 15px; border-radius: 6px; margin: 20px 0;">
                <p style="margin: 0 0 10px 0;"><strong>Référence PNR / GDS :</strong> <span style="font-family: monospace; color: #059669; font-weight: bold;">${esc(input.pnrReference)}</span></p>
                <p style="margin: 0;">Le document officiel de réservation est désormais accessible et téléchargeable depuis votre espace personnel.</p>
              </div>
              <p style="text-align: center; margin: 30px 0;">
                <a href="${url}" target="_blank" style="background: #071a36; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Télécharger mon billet PNR (PDF)</a>
              </p>
              <p>Merci de faire confiance à <strong>3M TRAVEL AGENCY</strong> pour votre mobilité internationale.</p>
              <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
              <p style="font-size: 11px; color: #64748b; text-align: center;">Ceci est un message automatique, veuillez ne pas y répondre directement.</p>
            </div>
          `,
        });
        emailNotificationDispatched = true;
        await db.insert(flightBookingRequestHistory).values({ requestId: input.requestId, action: "pnr_email_dispatched", changedBy: admin.email, oldValue: null, newValue: existing.candidateEmail, details: "Remise PNR envoyée par e-mail ; le document reste disponible dans l’espace client." });
      } catch (err) {
        console.error("[Email Notification Error] Impossible d'envoyer l'e-mail PNR:", err);
        await db.insert(flightBookingRequestHistory).values({ requestId: input.requestId, action: "pnr_email_dispatch_failed", changedBy: admin.email, oldValue: null, newValue: existing.candidateEmail, details: "Échec de remise PNR par e-mail ; le document reste disponible dans l’espace client." });
      }

      await sendFlightWhatsApp(db, existing, { type: "issued", route: issuedRoute(existing.flightData) }, { triggeredBy: admin.email });
      return { success: true, issuedPdfUrl: url, loyalty, clientSpaceReady, emailNotificationDispatched };
    }),

  exportAuditHistoryPdf: publicProcedure
    .input(z.object({ 
      sessionToken: z.string().min(1), 
      requestId: z.number().int().positive(),
      startDate: z.string().max(20).optional(),
      endDate: z.string().max(20).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Réservation introuvable." });
      
      let historyEntries = await db.select().from(flightBookingRequestHistory).where(eq(flightBookingRequestHistory.requestId, input.requestId)).orderBy(desc(flightBookingRequestHistory.createdAt)).limit(500);

      if (input.startDate) {
        const startTimestamp = new Date(input.startDate).getTime();
        if (!isNaN(startTimestamp)) {
          historyEntries = historyEntries.filter(h => new Date(h.createdAt).getTime() >= startTimestamp);
        }
      }
      if (input.endDate) {
        const endTimestamp = new Date(input.endDate).setHours(23, 59, 59, 999);
        if (!isNaN(endTimestamp)) {
          historyEntries = historyEntries.filter(h => new Date(h.createdAt).getTime() <= endTimestamp);
        }
      }

      const rowsHtml = historyEntries.map(h => `
        <tr>
          <td style="padding: 10px; border-bottom: 1px solid #cbd5e1; font-size: 11px;">${new Date(h.createdAt).toLocaleString("fr-FR")}</td>
          <td style="padding: 10px; border-bottom: 1px solid #cbd5e1; font-weight: bold; color: #1e3a8a;">${esc(h.action)}</td>
          <td style="padding: 10px; border-bottom: 1px solid #cbd5e1; font-size: 11px;">${esc(h.changedBy)}</td>
          <td style="padding: 10px; border-bottom: 1px solid #cbd5e1; font-size: 11px; color: #475569;">${esc(h.details || "—")}</td>
        </tr>
      `).join("");

      const html = `
        <!DOCTYPE html>
        <html lang="fr">
        <head>
          <meta charset="utf-8">
          <title>Rapport d'Audit - Dossier ${existing.requestRef}</title>
          <style>
            body { font-family: Arial, sans-serif; color: #0f172a; padding: 30px; background: #ffffff; }
            .header { background: #1e3a8a; color: white; padding: 20px; border-radius: 8px; margin-bottom: 25px; }
            h1 { margin: 0; font-size: 22px; }
            p { margin: 5px 0; font-size: 13px; color: #cbd5e1; }
            .meta { background: #f8fafc; border: 1px solid #e2e8f0; padding: 15px; border-radius: 8px; margin-bottom: 25px; }
            .meta p { color: #334155; font-size: 12px; }
            table { width: 100%; border-collapse: collapse; margin-top: 15px; }
            th { background: #f1f5f9; color: #1e293b; text-align: left; padding: 10px; font-size: 12px; border-bottom: 2px solid #cbd5e1; }
            .footer { margin-top: 40px; text-align: center; font-size: 10px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 15px; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>3M TRAVEL AGENCY — Rapport d’Audit & Initiales</h1>
            <p>Historique infalsifiable des validations, contrôles et émissions PNR</p>
          </div>
          <div class="meta">
            <p><strong>Référence Dossier :</strong> ${esc(existing.requestRef)}</p>
            <p><strong>Client :</strong> ${esc(existing.candidateEmail)}</p>
            <p><strong>Référence PNR / GDS :</strong> ${esc(existing.pnrReference || "Non émis")}</p>
            <p><strong>Statut Actuel :</strong> ${esc(existing.status)}</p>
            <p><strong>Généré par :</strong> ${esc(admin.email)} le ${new Date().toLocaleString("fr-FR")}</p>
          </div>
          <h3>Journal complet des événements et initiales</h3>
          <table>
            <thead>
              <tr>
                <th>Date / Heure</th>
                <th>Action</th>
                <th>Auteur / Agent</th>
                <th>Détails & Initiales</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
          <div class="footer">
            <p>Document officiel certifié généré par le système sécurisé de 3M GROUP SARL — Tous droits réservés.</p>
          </div>
        </body>
        </html>
      `;

      // Génération d'un véritable PDF avec jsPDF
      const doc = new jsPDF({ unit: "mm", format: "a4" });
      doc.setFont("helvetica", "bold");
      doc.setFontSize(18);
      doc.setTextColor(30, 58, 138);
      doc.text("3M TRAVEL AGENCY - Rapport d'Audit & Initiales", 15, 20);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(100, 116, 139);
      doc.text("Historique infalsifiable des validations, contrôles et émissions PNR", 15, 27);

      doc.setDrawColor(203, 213, 225);
      doc.line(15, 32, 195, 32);

      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(`Référence Dossier : ${existing.requestRef}`, 15, 42);
      doc.text(`Client : ${existing.candidateEmail}`, 15, 49);
      doc.text(`Référence PNR / GDS : ${existing.pnrReference || "Non émis"}`, 15, 56);
      doc.text(`Statut Actuel : ${existing.status}`, 115, 42);
      doc.text(`Généré par : ${admin.email}`, 115, 49);
      doc.text(`Date : ${new Date().toLocaleString("fr-FR")}`, 115, 56);

      // Génération du QR code d'authenticité
      try {
        const qrDataUrl = await QRCode.toDataURL(`https://3mtravelagency.com/verify?ref=${existing.requestRef}&t=${Date.now()}`);
        doc.addImage(qrDataUrl, "PNG", 165, 38, 25, 25);
      } catch (err) {
        console.error("[QR Code Error]:", err);
      }

      const tableRows = historyEntries.map(h => [
        new Date(h.createdAt).toLocaleString("fr-FR"),
        h.action,
        h.changedBy,
        h.details || "—"
      ]);

      (doc as any).autoTable({
        startY: 68,
        head: [["Date / Heure", "Action", "Auteur / Agent", "Détails & Initiales"]],
        body: tableRows,
        styles: { fontSize: 8, cellPadding: 3, fillColor: [255, 255, 255] },
        headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: "bold" },
        columnStyles: { 0: { cellWidth: 35 }, 1: { cellWidth: 35 }, 2: { cellWidth: 40 }, 3: { cellWidth: 60 } },
        didDrawPage: () => {
          // Filigrane de sécurité officiel
          doc.saveGraphicsState();
          doc.setFont("helvetica", "bold");
          doc.setFontSize(48);
          doc.setTextColor(230, 235, 245);
          doc.setGState(new (doc as any).GState({ opacity: 0.22 }));
          doc.text("3M TRAVEL AGENCY - CERTIFIÉ", 25, 150, { angle: 45 });
          doc.restoreGraphicsState();
        }
      });

      const pdfBuffer = Buffer.from(doc.output("arraybuffer"));
      const { url } = await storagePut(`audit-reports/${existing.requestRef}-audit-${Date.now()}.pdf`, pdfBuffer, "application/pdf");
      return { success: true, auditReportUrl: url, reference: existing.requestRef };
    }),

  exportAuditHistoryCsv: publicProcedure
    .input(z.object({ 
      sessionToken: z.string().min(1), 
      requestId: z.number().int().positive(),
      startDate: z.string().max(20).optional(),
      endDate: z.string().max(20).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Réservation introuvable." });
      
      let historyEntries = await db.select().from(flightBookingRequestHistory).where(eq(flightBookingRequestHistory.requestId, input.requestId)).orderBy(desc(flightBookingRequestHistory.createdAt)).limit(200);

      if (input.startDate) {
        const startTimestamp = new Date(input.startDate).getTime();
        if (!isNaN(startTimestamp)) {
          historyEntries = historyEntries.filter(h => new Date(h.createdAt).getTime() >= startTimestamp);
        }
      }
      if (input.endDate) {
        const endTimestamp = new Date(input.endDate).setHours(23, 59, 59, 999);
        if (!isNaN(endTimestamp)) {
          historyEntries = historyEntries.filter(h => new Date(h.createdAt).getTime() <= endTimestamp);
        }
      }

      const header = ["Date / Heure", "Action", "Auteur / Agent", "Détails & Initiales"];
      const rows = historyEntries.map(h => [
        new Date(h.createdAt).toLocaleString("fr-FR"),
        h.action,
        h.changedBy,
        h.details || ""
      ]);

      const csvContent = [header, ...rows].map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\r\n");
      const buffer = Buffer.from("\uFEFF" + csvContent, "utf-8");
      const { url } = await storagePut(`audit-reports/${existing.requestRef}-audit-${Date.now()}.csv`, buffer, "text/csv;charset=utf-8");
      return { success: true, csvUrl: url, reference: existing.requestRef };
    }),

  markPnrAsViewed: candidateProcedure
    .input(z.object({ requestId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(and(eq(flightBookingRequests.id, input.requestId), eq(flightBookingRequests.candidateId, ctx.candidate.id))).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Réservation introuvable." });
      if (!existing.pnrViewedAt) {
        await db.update(flightBookingRequests).set({ pnrViewedAt: new Date() }).where(eq(flightBookingRequests.id, input.requestId));
      }
      return { success: true };
    }),

  markPnrAsDownloaded: candidateProcedure
    .input(z.object({ requestId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(and(eq(flightBookingRequests.id, input.requestId), eq(flightBookingRequests.candidateId, ctx.candidate.id))).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Réservation introuvable." });
      const now = new Date();
      await db.update(flightBookingRequests).set({
        pnrViewedAt: existing.pnrViewedAt || now,
        pnrDownloadedAt: now,
      }).where(eq(flightBookingRequests.id, input.requestId));
      return { success: true };
    }),

  sendPnrReminderEmail: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), requestId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const admin = await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [existing] = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.id, input.requestId)).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Réservation introuvable." });
      if (!existing.issuedPdfUrl) throw new TRPCError({ code: "BAD_REQUEST", message: "Aucun PNR n'a encore été émis pour cette réservation." });

      await sendEmail({
        to: existing.candidateEmail,
        subject: `[Rappel 3M TRAVEL AGENCY] Téléchargement de votre billet PNR en attente - Dossier ${existing.requestRef}`,
        html: `
          <div style="font-family: Arial, sans-serif; padding: 20px; color: #1e293b; max-width: 600px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 8px;">
            <h2 style="color: #071a36; margin-top: 0;">Rappel : Votre billet PNR est disponible</h2>
            <p>Bonjour,</p>
            <p>Sauf erreur de notre part, vous n'avez pas encore consulté ou téléchargé votre document PNR final pour la référence de dossier <strong>${esc(existing.requestRef)}</strong>.</p>
            <div style="background: #fef3c7; padding: 15px; border-radius: 6px; margin: 20px 0; border: 1px solid #f59e0b;">
              <p style="margin: 0 0 10px 0; color: #b45309;"><strong>Référence PNR / GDS :</strong> <span style="font-family: monospace; font-weight: bold;">${esc(existing.pnrReference || 'N/A')}</span></p>
              <p style="margin: 0; color: #92400e;">Veuillez vous rendre dans votre espace personnel pour le récupérer dès que possible.</p>
            </div>
            <p style="text-align: center; margin: 30px 0;">
              <a href="${existing.issuedPdfUrl}" target="_blank" style="background: #d97706; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Télécharger mon billet PNR</a>
            </p>
            <p>Cordialement,<br/><strong>L'équipe 3M TRAVEL AGENCY</strong></p>
          </div>
        `,
      });

      await db.insert(flightBookingRequestHistory).values({
        requestId: input.requestId,
        action: "pnr_reminder_sent",
        changedBy: admin.email,
        oldValue: existing.status,
        newValue: existing.status,
        details: "Relance manuelle PNR non consulté envoyée par e-mail au client.",
      });

      return { success: true };
    }),

  exportPnrAuditCsv: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1) }))
    .query(async ({ input }) => {
      await assertAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const rows = await db.select().from(flightBookingRequests).orderBy(desc(flightBookingRequests.createdAt)).limit(10000);
      const headers = ["ID", "Reference", "Client", "Statut", "PNR", "Date Creation", "Date Vue PNR", "Date Telechargement PNR"];
      const csvLines = [headers.join(",")];
      for (const r of rows) {
        const viewed = r.pnrViewedAt ? new Date(r.pnrViewedAt).toISOString() : "Non consulté";
        const downloaded = r.pnrDownloadedAt ? new Date(r.pnrDownloadedAt).toISOString() : "Non téléchargé";
        csvLines.push([r.id, `"${r.requestRef}"`, `"${r.candidateEmail}"`, r.status, `"${r.pnrReference || ''}"`, new Date(r.createdAt).toISOString(), `"${viewed}"`, `"${downloaded}"`].join(","));
      }
      return { success: true, csvContent: csvLines.join("\n") };
    }),
});
