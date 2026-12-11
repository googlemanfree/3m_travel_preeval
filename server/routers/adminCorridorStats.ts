/**
 * Statistiques par pays et par corridor (administration) : charge les lignes réelles et délègue le calcul à shared/corridorStats.ts.
 * Lecture seule : aucune écriture, aucune donnée nominative renvoyée (uniquement des compteurs et des délais).
 * Mêmes sources que le tableau de bord de suivi (server/routers/adminTracking.ts) : dossiers en ligne, dossiers agence, journal des statuts ;
 * plus les candidatures études (pays de l'établissement) pour le corridor admission.
 */
import { TRPCError } from "@trpc/server";
import { and, eq, gte, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { adminActivityLogs, agencyDossierHistory, agencyDossiers, applications } from "../../drizzle/schema";
import { studyApplicationEvents, studyApplications, studyInstitutions, studyIntakes, studyPrograms } from "../../drizzle/studyCatalogSchema";
import type { StatusTransition } from "../../shared/adminTracking";
import { buildCorridorStats, type AdmissionApplicationRow, type AdmissionEventRow, type CorridorDossier } from "../../shared/corridorStats";
import { countryNameFr } from "../../shared/publicJobOffers";
import { logger } from "../_core/logger";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { requireValidAdminSession } from "./adminAuth";

const DAY = 24 * 60 * 60 * 1000;
/** Même profondeur d'historique que le tableau de bord de suivi. */
const HISTORY_DAYS = 365;

/** Le journal des statuts du circuit candidat indique la source dans `details` (même lecture que adminTracking). */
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

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Candidatures études : facultatif (catalogue études absent = corridor admission vide, jamais une erreur). */
async function loadAdmissions(db: Db): Promise<{ applications: AdmissionApplicationRow[]; events: AdmissionEventRow[] }> {
  try {
    const rows = await db.select({ id: studyApplications.id, status: studyApplications.status, countryCode: studyInstitutions.countryCode, submittedAt: studyApplications.submittedAt, lastStatusAt: studyApplications.lastStatusAt })
      .from(studyApplications)
      .innerJoin(studyIntakes, eq(studyIntakes.id, studyApplications.intakeId))
      .innerJoin(studyPrograms, eq(studyPrograms.id, studyIntakes.programId))
      .innerJoin(studyInstitutions, eq(studyInstitutions.id, studyPrograms.institutionId))
      .limit(20000);
    const events: AdmissionEventRow[] = [];
    const ids = rows.map((row) => row.id);
    for (let index = 0; index < ids.length; index += 500) {
      const part = ids.slice(index, index + 500);
      events.push(...await db.select({ applicationId: studyApplicationEvents.applicationId, action: studyApplicationEvents.action, at: studyApplicationEvents.createdAt })
        .from(studyApplicationEvents).where(inArray(studyApplicationEvents.applicationId, part)));
    }
    return { applications: rows, events };
  } catch (error) {
    logger.warn("admin_corridor_stats.admissions_unavailable", { message: error instanceof Error ? error.message : String(error) });
    return { applications: [], events: [] };
  }
}

export const adminCorridorStatsRouter = router({
  adminCorridorStats: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      days: z.number().int().min(7).max(365).default(90),
      staleDays: z.number().int().min(2).max(120).default(7),
    }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const now = new Date();
      const historySince = new Date(now.getTime() - HISTORY_DAYS * DAY);
      try {
        const [onlineRows, agencyRows, workflowLogs, agencyHistory, admissions] = await Promise.all([
          db.select({ id: applications.id, reference: applications.dossierNumber, status: applications.dossierStatus, destination: applications.destination, procedure: applications.visaType, createdAt: applications.createdAt, lastStatusAt: applications.lastStatusUpdateAt, updatedAt: applications.updatedAt })
            .from(applications).where(isNull(applications.deletedAt)).limit(20000),
          db.select({ id: agencyDossiers.id, status: agencyDossiers.status, destination: agencyDossiers.destination, procedure: agencyDossiers.visaType, createdAt: agencyDossiers.createdAt, lastStatusAt: agencyDossiers.lastStatusChangeAt, updatedAt: agencyDossiers.updatedAt })
            .from(agencyDossiers).where(isNull(agencyDossiers.deletedAt)).limit(20000),
          db.select({ recordId: adminActivityLogs.evaluationId, from: adminActivityLogs.oldStatus, to: adminActivityLogs.newStatus, details: adminActivityLogs.details, at: adminActivityLogs.createdAt })
            .from(adminActivityLogs)
            .where(and(eq(adminActivityLogs.action, "status_changed"), inArray(adminActivityLogs.evaluationType, ["candidate_workflow", "candidate_workflow_rollback"]), gte(adminActivityLogs.createdAt, historySince)))
            .limit(50000),
          db.select({ dossierId: agencyDossierHistory.dossierId, from: agencyDossierHistory.oldValue, to: agencyDossierHistory.newValue, at: agencyDossierHistory.createdAt })
            .from(agencyDossierHistory).where(and(eq(agencyDossierHistory.action, "status_changed"), gte(agencyDossierHistory.createdAt, historySince))).limit(50000),
          loadAdmissions(db),
        ]);

        // Aucun nom ni coordonnée : seuls la référence technique, le statut, la destination, la procédure et les dates servent au calcul.
        const dossiers: CorridorDossier[] = [
          ...onlineRows.map((row) => ({ ref: `online_${row.id}`, source: "online" as const, reference: row.reference, fullName: "", status: row.status, destination: row.destination, procedure: row.procedure, createdAt: row.createdAt, lastStatusAt: row.lastStatusAt, updatedAt: row.updatedAt })),
          ...agencyRows.map((row) => ({ ref: `agency_${row.id}`, source: "agency" as const, reference: `agency_${row.id}`, fullName: "", status: row.status, destination: row.destination, procedure: row.procedure, createdAt: row.createdAt, lastStatusAt: row.lastStatusAt, updatedAt: row.updatedAt })),
        ];
        const transitions: StatusTransition[] = [];
        for (const log of workflowLogs) {
          const source = parseSource(log.details);
          if (!source || !log.recordId || !log.to) continue;
          transitions.push({ ref: `${source}_${log.recordId}`, from: log.from, to: log.to, at: log.at });
        }
        for (const row of agencyHistory) if (row.to) transitions.push({ ref: `agency_${row.dossierId}`, from: row.from, to: row.to.trim(), at: row.at });

        return buildCorridorStats({
          now, periodDays: input.days, staleDays: input.staleDays, dossiers, transitions,
          admissionApplications: admissions.applications, admissionEvents: admissions.events, countryLabel: countryNameFr,
        });
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        logger.error("admin_corridor_stats.failed", {}, error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Statistiques indisponibles pour le moment. Réessayez dans quelques instants." });
      }
    }),
});
