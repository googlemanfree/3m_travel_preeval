/**
 * Chargement des lignes servant aux statistiques par pays et par corridor (shared/corridorStats.ts) : dossiers en ligne, dossiers
 * agence, journal des statuts, candidatures études. Partagé par l'onglet « Pays et corridors » (server/routers/adminCorridorStats.ts)
 * et le rapport hebdomadaire (server/services/weeklyReport.ts). Lecture seule, aucune donnée nominative.
 */
import { and, eq, gte, inArray, isNull } from "drizzle-orm";
import { adminActivityLogs, agencyDossierHistory, agencyDossiers, applications } from "../../drizzle/schema";
import { studyApplicationEvents, studyApplications, studyInstitutions, studyIntakes, studyPrograms } from "../../drizzle/studyCatalogSchema";
import type { StatusTransition } from "../../shared/adminTracking";
import type { AdmissionApplicationRow, AdmissionEventRow, CorridorDossier } from "../../shared/corridorStats";
import { logger } from "../_core/logger";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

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

export type CorridorInputs = { dossiers: CorridorDossier[]; transitions: StatusTransition[]; admissions: { applications: AdmissionApplicationRow[]; events: AdmissionEventRow[] } };

export async function loadCorridorInputs(db: Db, now: Date = new Date()): Promise<CorridorInputs> {
  const historySince = new Date(now.getTime() - HISTORY_DAYS * DAY);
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

  return { dossiers, transitions, admissions };
}
