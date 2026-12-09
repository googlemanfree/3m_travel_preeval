/**
 * Tableau de bord de suivi (administration) : charge les lignes utiles et délègue tout le calcul à shared/adminTracking.ts.
 * Lecture seule : aucune écriture en base, aucune donnée de contact renvoyée (nom et référence du dossier uniquement).
 */
import { TRPCError } from "@trpc/server";
import { and, eq, gte, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { adminActivityLogs, agencyDossierHistory, agencyDossiers, applications, candidates, evaluations } from "../../drizzle/schema";
import { placementCandidateProfiles, placementOrganizations, placementProfileSubmissions } from "../../drizzle/placementPortalSchema";
import { buildTrackingDashboard, type CandidateActivationRow, type StatusTransition, type TrackedDossier } from "../../shared/adminTracking";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { requireValidAdminSession } from "./adminAuth";

const DAY = 24 * 60 * 60 * 1000;
/** Le journal des statuts est relu sur un an au plus : assez pour reconstituer les étapes des dossiers en cours. */
const HISTORY_DAYS = 365;

const chunk = <T,>(values: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let index = 0; index < values.length; index += size) out.push(values.slice(index, index + size));
  return out;
};

function parseSource(details: string | null): "online" | "agency" | null {
  if (!details) return null;
  try {
    const parsed = JSON.parse(details) as { source?: unknown; event?: unknown };
    if (parsed.event === "payment_cancelled") return null;
    return parsed.source === "agency" ? "agency" : parsed.source === "online" ? "online" : null;
  } catch {
    return null;
  }
}

export const adminTrackingRouter = router({
  adminTrackingDashboard: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      days: z.number().int().min(7).max(365).default(30),
      staleDays: z.number().int().min(2).max(120).default(7),
    }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const now = new Date();
      const historySince = new Date(now.getTime() - HISTORY_DAYS * DAY);
      const periodSince = new Date(now.getTime() - input.days * DAY);
      try {
        const [onlineRows, agencyRows, workflowLogs, agencyHistory, summaries, submissions, evaluationRows] = await Promise.all([
          db.select({ id: applications.id, reference: applications.dossierNumber, fullName: applications.fullName, status: applications.dossierStatus, destination: applications.destination, createdAt: applications.createdAt, lastStatusAt: applications.lastStatusUpdateAt, updatedAt: applications.updatedAt })
            .from(applications).where(isNull(applications.deletedAt)).limit(20000),
          db.select({ id: agencyDossiers.id, fullName: agencyDossiers.fullName, status: agencyDossiers.status, destination: agencyDossiers.destination, createdAt: agencyDossiers.createdAt, lastStatusAt: agencyDossiers.lastStatusChangeAt, updatedAt: agencyDossiers.updatedAt })
            .from(agencyDossiers).where(isNull(agencyDossiers.deletedAt)).limit(20000),
          db.select({ recordId: adminActivityLogs.evaluationId, from: adminActivityLogs.oldStatus, to: adminActivityLogs.newStatus, details: adminActivityLogs.details, at: adminActivityLogs.createdAt })
            .from(adminActivityLogs)
            .where(and(eq(adminActivityLogs.action, "status_changed"), inArray(adminActivityLogs.evaluationType, ["candidate_workflow", "candidate_workflow_rollback"]), gte(adminActivityLogs.createdAt, historySince)))
            .limit(50000),
          db.select({ dossierId: agencyDossierHistory.dossierId, from: agencyDossierHistory.oldValue, to: agencyDossierHistory.newValue, at: agencyDossierHistory.createdAt })
            .from(agencyDossierHistory).where(and(eq(agencyDossierHistory.action, "status_changed"), gte(agencyDossierHistory.createdAt, historySince))).limit(50000),
          db.select({ summaryStatus: placementCandidateProfiles.summaryStatus, summaryValidatedAt: placementCandidateProfiles.summaryValidatedAt, createdAt: placementCandidateProfiles.createdAt })
            .from(placementCandidateProfiles).where(isNull(placementCandidateProfiles.archivedAt)).limit(20000),
          db.select({ status: placementProfileSubmissions.status, organizationType: placementOrganizations.organizationType, submittedAt: placementProfileSubmissions.submittedAt, lastResponseAt: placementProfileSubmissions.lastResponseAt })
            .from(placementProfileSubmissions).innerJoin(placementOrganizations, eq(placementOrganizations.id, placementProfileSubmissions.organizationId)).limit(20000),
          db.select({ candidateId: evaluations.candidateId, email: evaluations.email, createdAt: evaluations.createdAt })
            .from(evaluations).where(gte(evaluations.createdAt, periodSince)).limit(20000),
        ]);

        const dossiers: TrackedDossier[] = [
          ...onlineRows.map((row) => ({ ref: `online_${row.id}`, source: "online" as const, reference: row.reference, fullName: row.fullName, status: row.status, destination: row.destination, createdAt: row.createdAt, lastStatusAt: row.lastStatusAt, updatedAt: row.updatedAt })),
          ...agencyRows.map((row) => ({ ref: `agency_${row.id}`, source: "agency" as const, reference: `3M-AGN-${row.id.toString().padStart(4, "0")}`, fullName: row.fullName, status: row.status, destination: row.destination, createdAt: row.createdAt, lastStatusAt: row.lastStatusAt, updatedAt: row.updatedAt })),
        ];
        const transitions: StatusTransition[] = [];
        for (const log of workflowLogs) {
          const source = parseSource(log.details);
          if (!source || !log.recordId || !log.to) continue;
          transitions.push({ ref: `${source}_${log.recordId}`, from: log.from, to: log.to, at: log.at });
        }
        for (const row of agencyHistory) if (row.to) transitions.push({ ref: `agency_${row.dossierId}`, from: row.from, to: row.to.trim(), at: row.at });

        // Comptes liés aux évaluations de la période (par identifiant ou par e-mail) pour mesurer la conversion en dossier actif.
        const ids = Array.from(new Set(evaluationRows.map((row) => row.candidateId).filter((id): id is number => typeof id === "number")));
        const emails = Array.from(new Set(evaluationRows.map((row) => row.email.trim()).filter(Boolean)));
        const linked: CandidateActivationRow[] = [];
        const columns = { id: candidates.id, email: candidates.email, activeDossierSetAt: candidates.activeDossierSetAt };
        for (const part of chunk(ids, 500)) linked.push(...await db.select(columns).from(candidates).where(and(isNull(candidates.deletedAt), inArray(candidates.id, part))));
        for (const part of chunk(emails, 500)) linked.push(...await db.select(columns).from(candidates).where(and(isNull(candidates.deletedAt), inArray(candidates.email, part))));

        return buildTrackingDashboard({
          now, periodDays: input.days, staleDays: input.staleDays, dossiers, transitions, summaries, submissions,
          evaluations: evaluationRows, candidates: Array.from(new Map(linked.map((row) => [row.id, row] as const)).values()),
        });
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Tableau de bord indisponible pour le moment. Réessayez dans quelques instants." });
      }
    }),
});
