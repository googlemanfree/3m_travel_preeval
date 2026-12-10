/**
 * Alertes de relance (administration) : charge les dossiers ouverts, leurs pièces manquantes et les candidatures études en attente
 * de réponse, puis délègue le calcul à shared/followUpAlerts.ts. Lecture seule.
 *
 * Données renvoyées : nom, référence, raison du blocage, pièces manquantes, lien WhatsApp prêt (le numéro n'apparaît que dans ce lien,
 * comme le bouton « Relancer » de la liste) et adresse de contact de l'établissement partenaire si elle est connue.
 * L'adresse e-mail du candidat n'est jamais renvoyée : l'e-mail de relance part du serveur (procédure de relance des pièces de la 360).
 */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { whatsappLink } from "../../shared/candidateRelance";
import { buildDocumentsRelanceMessage, DEFAULT_FOLLOW_UP_DAYS } from "../../shared/followUpAlerts";
import { loadFollowUpAlerts } from "../services/followUpAlertsLoader";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { requireAdminSessionFromCookie } from "./adminAuth";

export const followUpAlertsRouter = router({
  list: publicProcedure
    .input(z.object({ staleDays: z.number().int().min(1).max(120).default(DEFAULT_FOLLOW_UP_DAYS), origin: z.string().url().max(200).optional() }))
    .query(async ({ input, ctx }) => {
      await requireAdminSessionFromCookie(ctx.req.headers.cookie);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
      const { now, alerts, counts, phoneByRef, contactByInstitution, institutionByApplication } = await loadFollowUpAlerts(db, { staleDays: input.staleDays });
      const spaceUrl = input.origin ? `${new URL(input.origin).origin}/mon-espace` : undefined;
      return {
        generatedAt: now.toISOString(),
        staleDays: input.staleDays,
        counts,
        alerts: alerts.map((alert) => ({
          ...alert,
          whatsappHref: alert.kind === "missing_documents" ? whatsappLink(phoneByRef.get(alert.ref), buildDocumentsRelanceMessage(alert, spaceUrl)) : null,
          /** L'e-mail serveur liste les pièces de la checklist : possible seulement si la checklist en contient. */
          canEmail: alert.kind === "missing_documents" && alert.missingDocuments.length > 0,
          institutionEmail: alert.study ? contactByInstitution.get(institutionByApplication.get(alert.study.applicationId) ?? 0) ?? null : null,
        })),
      };
    }),
});
