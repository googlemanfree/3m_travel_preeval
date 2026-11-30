import { and, desc, eq, inArray, like } from "drizzle-orm";
import { adminAuditLogs, privacyAuditEvents } from "../../drizzle/schema";
import { buildDossierJournal, type JournalEntry } from "../../shared/dossierJournal";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Interventions de l'équipe sur un dossier. `refs` : références du dossier (« online_12 », « agency_5 ») et numéro de compte client en texte. Lecture seule. */
export async function loadDossierJournal(db: Db, refs: string[], accountId: number | null): Promise<JournalEntry[]> {
  const ids = Array.from(new Set([...refs, ...(accountId ? [String(accountId)] : [])]));
  if (ids.length === 0) return [];
  const [audit, privacy] = await Promise.all([
    db.select({ id: adminAuditLogs.id, action: adminAuditLogs.action, adminEmail: adminAuditLogs.adminEmail, details: adminAuditLogs.details, createdAt: adminAuditLogs.createdAt })
      .from(adminAuditLogs)
      .where(and(inArray(adminAuditLogs.resourceType, ["dossier", "candidate"]), inArray(adminAuditLogs.resourceId, ids), eq(adminAuditLogs.outcome, "success")))
      .orderBy(desc(adminAuditLogs.createdAt)).limit(80).catch(() => []),
    accountId
      ? db.select({ id: privacyAuditEvents.id, action: privacyAuditEvents.action, actorLabel: privacyAuditEvents.actorLabel, details: privacyAuditEvents.details, createdAt: privacyAuditEvents.createdAt })
        .from(privacyAuditEvents)
        .where(and(eq(privacyAuditEvents.actorType, "admin"), eq(privacyAuditEvents.resourceType, "candidate"), eq(privacyAuditEvents.resourceId, String(accountId)), like(privacyAuditEvents.action, "profile.%")))
        .orderBy(desc(privacyAuditEvents.createdAt)).limit(40).catch(() => [])
      : Promise.resolve([]),
  ]);
  return buildDossierJournal(audit, privacy);
}
