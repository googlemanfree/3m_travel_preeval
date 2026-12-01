import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { requireValidAdminSession } from "./adminAuth";
import { isTrackableRef, issueTrackingLink, loadTrackingView, resolveTrackingToken, revokeTrackingLink } from "../services/trackingLinks";
import { createSubmissionGuard } from "../_core/publicRateLimit";

/** Essais de code de suivi : par connexion, et au total (protège aussi contre un balayage réparti). */
const trackingAttemptGuard = createSubmissionGuard({
  perClient: { limit: 30, windowMs: 60 * 60_000 },
  perEmail: { limit: 200, windowMs: 60 * 60_000 },
  global: { limit: 5000, windowMs: 60 * 60_000 },
});

/**
 * Suivi de dossier par lien privé. Côté conseiller : générer (ou remplacer) et révoquer le lien. Côté client : lecture seule par jeton ;
 * toute erreur répond pareil (« lien invalide ou expiré ») pour ne rien apprendre à qui devine un jeton.
 */
export const dossierTrackingRouter = router({
  issue: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), candidateId: z.string().min(1).max(40) }))
    .mutation(async ({ input, ctx }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      if (!isTrackableRef(input.candidateId)) throw new TRPCError({ code: "BAD_REQUEST", message: "Ce type de dossier n'a pas de lien de suivi." });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
      if (!(await loadTrackingView(db, input.candidateId))) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable." });
      const link = await issueTrackingLink(db, { ref: input.candidateId, by: admin.email });
      const { recordAdminAuditFromContext } = await import("../services/adminAudit");
      await recordAdminAuditFromContext(ctx as any, { adminAccountId: admin.id ?? null, adminEmail: admin.email, action: "tracking_link_issued", category: "access", resourceType: "dossier", resourceId: input.candidateId, details: { expiresAt: link.expiresAt } } as any);
      return { path: `/suivi/${link.token}`, expiresAt: link.expiresAt };
    }),

  revoke: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), candidateId: z.string().min(1).max(40) }))
    .mutation(async ({ input, ctx }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
      const revoked = isTrackableRef(input.candidateId) ? await revokeTrackingLink(db, input.candidateId) : false;
      const { recordAdminAuditFromContext } = await import("../services/adminAudit");
      await recordAdminAuditFromContext(ctx as any, { adminAccountId: admin.id ?? null, adminEmail: admin.email, action: "tracking_link_revoked", category: "access", resourceType: "dossier", resourceId: input.candidateId, details: { revoked } } as any);
      return { revoked };
    }),

  view: publicProcedure
    .input(z.object({ token: z.string().min(8).max(64) }))
    .query(async ({ input, ctx }) => {
      // Limite d'essais par connexion : impossible de deviner des codes de suivi en série (30 essais par heure et par connexion).
      trackingAttemptGuard.assertAllowed((ctx as { req?: unknown })?.req as never, input.token.slice(0, 6));
      const invalid = new TRPCError({ code: "NOT_FOUND", message: "Ce lien est invalide ou a expiré. Demandez-en un nouveau à votre conseiller." });
      const db = await getDb();
      if (!db) throw invalid;
      const ref = await resolveTrackingToken(db, input.token);
      if (!ref) throw invalid;
      const view = await loadTrackingView(db, ref);
      if (!view) throw invalid;
      return view;
    }),
});
