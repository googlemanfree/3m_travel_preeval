import { createHash } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { agencyDossiers, agencySettings, applications, candidates, customerReviews, evaluations, flightBookingRequests } from "../../drizzle/schema";
import { COMPANY_PROFILE } from "../../client/src/lib/companyContacts";
import { PRIVACY_DELETION_EMAIL_PREFIX, PRIVACY_DELETION_REQUEST_PREFIX, parsePrivacyDeletionRequest, privacyDeletionRequestKey, type PrivacyDeletionRequest } from "../../shared/privacyRequests";
import { getDb } from "../db";
import { sendEmail } from "../_core/email";
import { createSubmissionGuard } from "../_core/publicRateLimit";
import { publicProcedure, router } from "../_core/trpc";
import { requireValidAdminSession } from "./adminAuth";
import { notifyAdmins } from "./adminNotifications";
import { candidateProcedure } from "./candidate";
import { buildDeletionRequestAckEmail, buildDeletionRequestHandledEmail } from "../services/privacyEmails";
import { agencyEmailMatches } from "../services/agencyDossierEmail";
import { evaluationEmailMatches } from "../services/evaluationEmail";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

async function requireDb(): Promise<Db> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  return db;
}

/** Clé de stockage d'une demande publique sans compte : empreinte de l'adresse (≤ 100 caractères, aucune adresse en clair dans la clé). */
export const privacyDeletionEmailKey = (email: string): string =>
  `${PRIVACY_DELETION_EMAIL_PREFIX}${createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 40)}`;

/** Peu de demandes légitimes : 3 par adresse et par jour, 5 par connexion et par heure, plafond global contre l'abus. */
export const publicDeletionGuard = createSubmissionGuard({
  perClient: { limit: 5, windowMs: 60 * 60_000 },
  perEmail: { limit: 3, windowMs: 24 * 60 * 60_000 },
  global: { limit: 200, windowMs: 60 * 60_000 },
});

export const candidatePrivacyRouter = router({
  /**
   * Export de ses propres données (portabilité) : tout ce que l'agence conserve, filtré strictement par identifiant ou
   * e-mail du candidat connecté. Les documents restent téléchargeables depuis leurs sections habituelles (nom, type et
   * date sont donnés ici, pas le contenu binaire, pour rester léger et immédiat).
   */
  myDataExport: candidateProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const email = ctx.candidate.email.trim().toLowerCase();
    const [profile] = await db.select().from(candidates).where(eq(candidates.id, ctx.candidate.id)).limit(1);
    const { passwordHash: _profileHash, ...profileWithoutSecret } = (profile ?? ctx.candidate) as Record<string, unknown> & { passwordHash?: unknown };
    const onlineApplications = await db.select().from(applications).where(eq(applications.candidateId, ctx.candidate.id)).limit(200);
    const agencyDossierRows = await db.select().from(agencyDossiers).where(agencyEmailMatches(ctx.candidate.email)).limit(200);
    const evaluationRows = await db.select().from(evaluations).where(evaluationEmailMatches(ctx.candidate.email)).limit(200);
    const flightRequests = await db.select().from(flightBookingRequests).where(eq(flightBookingRequests.candidateId, ctx.candidate.id)).limit(200);
    const reviews = await db.select().from(customerReviews).where(eq(customerReviews.email, ctx.candidate.email)).limit(50);
    return {
      exportedAt: new Date().toISOString(),
      profile: profileWithoutSecret,
      onlineApplications: onlineApplications.map((row) => ({ dossierNumber: row.dossierNumber, destination: row.destination, dossierStatus: row.dossierStatus, createdAt: row.createdAt, updatedAt: row.updatedAt })),
      agencyDossiers: agencyDossierRows.map((row) => ({ fullName: row.fullName, destination: row.destination, visaType: row.visaType, status: row.status, createdAt: row.createdAt, updatedAt: row.updatedAt })),
      evaluations: evaluationRows.map((row) => ({ createdAt: row.createdAt, projectType: row.projectType, destinationCountry: row.destinationCountry, finalResponseSentAt: row.finalResponseSentAt })),
      flightBookingRequests: flightRequests.map((row) => ({ requestRef: row.requestRef, status: row.status, flightData: row.flightData, passengerData: row.passengerData, createdAt: row.createdAt })),
      reviews: reviews.map((row) => ({ rating: row.rating, reviewText: row.reviewText, status: row.status, createdAt: row.createdAt })),
      note: "Cet export couvre vos données structurées. Vos documents déposés restent téléchargeables depuis les sections où vous les avez envoyés.",
    };
  }),

  /**
   * Demande de suppression de compte : n'efface rien. Un conseiller vérifie d'abord les obligations de conservation
   * (dossier en cours, comptabilité) avant toute suppression réelle, effectuée à part.
   */
  requestDeletion: candidateProcedure.mutation(async ({ ctx }) => {
    const db = await requireDb();
    const key = privacyDeletionRequestKey(ctx.candidate.id);
    const [existing] = await db.select({ id: agencySettings.id, settingValue: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
    const existingRequest = existing ? parsePrivacyDeletionRequest(existing.settingValue) : null;
    if (existingRequest?.status === "pending") return { success: true, alreadyPending: true };

    const request: PrivacyDeletionRequest = { candidateId: ctx.candidate.id, email: ctx.candidate.email, fullName: ctx.candidate.fullName, requestedAt: new Date().toISOString(), status: "pending" };
    if (existing) await db.update(agencySettings).set({ settingValue: JSON.stringify(request) }).where(eq(agencySettings.id, existing.id));
    else await db.insert(agencySettings).values({ settingKey: key, settingValue: JSON.stringify(request) });

    await notifyAdmins({ type: "new_contact_message", title: "Demande de suppression de compte", message: `${ctx.candidate.fullName} (${ctx.candidate.email}) demande la suppression de son compte.`, relatedId: String(ctx.candidate.id), targetAdminType: "accompagnement" });
    let acknowledged = false;
    try {
      const ack = buildDeletionRequestAckEmail({ fullName: ctx.candidate.fullName, whatsappDisplay: COMPANY_PROFILE.offices.cameroon.whatsappDisplay });
      await sendEmail({ to: ctx.candidate.email, subject: ack.subject, html: ack.html });
      acknowledged = true;
    } catch (error) {
      console.error("[CandidatePrivacy] deletion request acknowledgement failed", error);
    }
    return { success: true, alreadyPending: false, acknowledged };
  }),

  /**
   * Demande de suppression SANS connexion (page publique /supprimer-mon-compte, exigée par Google Play et l'App Store).
   * N'efface rien et ne révèle jamais si l'adresse correspond à un compte : la réponse est identique dans tous les cas.
   * Un conseiller vérifie l'identité et les obligations de conservation avant toute suppression réelle ; l'accusé envoyé à
   * l'adresse saisie permet au vrai titulaire de signaler une demande qu'il n'a pas faite.
   */
  requestDeletionPublic: publicProcedure
    .input(z.object({ email: z.string().trim().toLowerCase().email().max(320), fullName: z.string().trim().max(120).default("") }))
    .mutation(async ({ input, ctx }) => {
      publicDeletionGuard.assertAllowed(ctx.req, input.email);
      const db = await requireDb();
      const [candidate] = await db.select({ id: candidates.id, fullName: candidates.fullName }).from(candidates).where(eq(candidates.email, input.email)).limit(1);
      const key = candidate ? privacyDeletionRequestKey(candidate.id) : privacyDeletionEmailKey(input.email);
      const fullName = candidate?.fullName || input.fullName || input.email;
      const [existing] = await db.select({ id: agencySettings.id, settingValue: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
      const existingRequest = existing ? parsePrivacyDeletionRequest(existing.settingValue) : null;
      const generic = { success: true } as const;
      if (existingRequest?.status === "pending") return generic;

      const request: PrivacyDeletionRequest = { candidateId: candidate?.id ?? 0, source: "public_form", email: input.email, fullName, requestedAt: new Date().toISOString(), status: "pending" };
      if (existing) await db.update(agencySettings).set({ settingValue: JSON.stringify(request) }).where(eq(agencySettings.id, existing.id));
      else await db.insert(agencySettings).values({ settingKey: key, settingValue: JSON.stringify(request) });

      await notifyAdmins({ type: "new_contact_message", title: "Demande de suppression de compte (page publique)", message: `${fullName} (${input.email}) demande la suppression de son compte${candidate ? "" : " — aucun compte candidat trouvé, vérifier évaluations, dossiers et vols liés à cette adresse"}. Vérifier l'identité avant toute suppression.` });
      try {
        const ack = buildDeletionRequestAckEmail({ fullName: input.fullName, whatsappDisplay: COMPANY_PROFILE.offices.cameroon.whatsappDisplay, publicForm: true });
        await sendEmail({ to: input.email, subject: ack.subject, html: ack.html });
      } catch (error) {
        console.error("[CandidatePrivacy] public deletion request acknowledgement failed", error);
      }
      return generic;
    }),

  // ─── Côté administration ──────────────────────────────────────────────────────────────────────────────────────

  /** Demandes de suppression en attente, pour que l'équipe les traite manuellement. */
  listDeletionRequests: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1) }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await requireDb();
      const rows = await db.select({ settingKey: agencySettings.settingKey, settingValue: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, `${PRIVACY_DELETION_REQUEST_PREFIX}%`)).limit(500);
      const parsed = rows.map((row) => parsePrivacyDeletionRequest(row.settingValue)).filter((request): request is PrivacyDeletionRequest => Boolean(request));
      return parsed.filter((request) => request.status === "pending").sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
    }),

  /** Clôt une demande avec une réponse au candidat ; n'exécute aucune suppression elle-même. */
  resolveDeletionRequest: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1),
      /** 0 (ou absent) pour une demande publique sans compte, identifiée par l'adresse e-mail. */
      candidateId: z.number().int().min(0).default(0),
      email: z.string().trim().toLowerCase().email().max(320).optional(),
      note: z.string().trim().max(1000).default(""),
    }).refine((value) => value.candidateId > 0 || Boolean(value.email), { message: "Identifiant de candidat ou adresse e-mail requis." }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await requireDb();
      const key = input.candidateId > 0 ? privacyDeletionRequestKey(input.candidateId) : privacyDeletionEmailKey(input.email ?? "");
      const [existing] = await db.select({ id: agencySettings.id, settingValue: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
      const request = existing ? parsePrivacyDeletionRequest(existing.settingValue) : null;
      if (!existing || !request) throw new TRPCError({ code: "NOT_FOUND", message: "Demande de suppression introuvable." });
      if (request.status === "done") return { success: true, alreadyHandled: true, notified: false };
      const resolved: PrivacyDeletionRequest = { ...request, status: "done", handledBy: admin.email, handledAt: new Date().toISOString(), note: input.note };
      await db.update(agencySettings).set({ settingValue: JSON.stringify(resolved) }).where(eq(agencySettings.id, existing.id));
      let notified = false;
      try {
        const email = buildDeletionRequestHandledEmail({ fullName: request.fullName, note: input.note });
        await sendEmail({ to: request.email, subject: email.subject, html: email.html });
        notified = true;
      } catch (error) {
        console.error("[CandidatePrivacy] deletion request resolution notification failed", error);
      }
      return { success: true, alreadyHandled: false, notified };
    }),
});
