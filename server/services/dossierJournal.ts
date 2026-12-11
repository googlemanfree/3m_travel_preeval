import { and, desc, eq, inArray, like, or } from "drizzle-orm";
import { adminAccounts, adminActivityLogs, adminAuditLogs, agencyDossierHistory, privacyAuditEvents } from "../../drizzle/schema";
import { caseActivityLogs, cases } from "../../drizzle/caseTrackingSchema";
import { buildDossierJournal, journalKind, journalLabel, type ExtraJournalEntry, type JournalEntry } from "../../shared/dossierJournal";
import { dossierStatusLabel } from "../../shared/dossierStages";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

const ROLE_LABELS: Record<string, string> = { candidate: "Candidat", system: "Automatique", admin: "Administrateur" };
const VERIFICATION_LABELS: Record<string, string> = { verified: "validée", approved: "validée", rejected: "refusée", pending: "à vérifier" };

const statusText = (value: string | null | undefined) => {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try { const parsed = JSON.parse(raw); if (typeof parsed === "string") return dossierStatusLabel(parsed); } catch { /* texte brut */ }
  return dossierStatusLabel(raw);
};

function sourceOf(details: string | null): "online" | "agency" | null {
  if (!details) return null;
  try {
    const parsed = JSON.parse(details) as { source?: unknown };
    return parsed.source === "agency" ? "agency" : parsed.source === "online" ? "online" : null;
  } catch { return null; }
}

/**
 * Journal d'activité d'un dossier. `refs` : références du dossier (« online_12 », « agency_5 »), `accountId` : compte client lié.
 * Sources : audit administrateur (relances, liens, responsable, pièces validées / refusées), confidentialité (bilan rouvert…),
 * activité du dossier opérationnel (pièces, messages, relances e-mail, étapes) et changements de statut. Lecture seule.
 */
export async function loadDossierJournal(db: Db, refs: string[], accountId: number | null): Promise<JournalEntry[]> {
  const ids = Array.from(new Set([...refs, ...(accountId ? [String(accountId), `account_${accountId}`] : [])]));
  if (ids.length === 0) return [];
  const onlineIds = refs.filter((ref) => ref.startsWith("online_")).map((ref) => Number(ref.slice(7))).filter(Number.isFinite);
  const agencyIds = refs.filter((ref) => ref.startsWith("agency_")).map((ref) => Number(ref.slice(7))).filter(Number.isFinite);
  const accountOnly = refs.some((ref) => ref.startsWith("account_"));

  const caseConditions = [
    onlineIds.length ? inArray(cases.legacyApplicationId, onlineIds) : undefined,
    agencyIds.length ? inArray(cases.legacyAgencyDossierId, agencyIds) : undefined,
    accountOnly && accountId ? eq(cases.candidateId, accountId) : undefined,
  ].filter(Boolean);

  const [audit, privacy, caseRows, statusLogs, agencyHistory] = await Promise.all([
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
    caseConditions.length
      ? db.select({ id: cases.id }).from(cases).where(caseConditions.length === 1 ? caseConditions[0] : or(...caseConditions)).limit(5).catch(() => [])
      : Promise.resolve([]),
    onlineIds.length || agencyIds.length
      ? db.select({ id: adminActivityLogs.id, adminEmail: adminActivityLogs.adminEmail, recordId: adminActivityLogs.evaluationId, from: adminActivityLogs.oldStatus, to: adminActivityLogs.newStatus, details: adminActivityLogs.details, createdAt: adminActivityLogs.createdAt })
        .from(adminActivityLogs)
        .where(and(eq(adminActivityLogs.action, "status_changed"), inArray(adminActivityLogs.evaluationType, ["candidate_workflow", "candidate_workflow_rollback"]), inArray(adminActivityLogs.evaluationId, [...onlineIds, ...agencyIds].map(String))))
        .orderBy(desc(adminActivityLogs.createdAt)).limit(60).catch(() => [])
      : Promise.resolve([]),
    agencyIds.length
      ? db.select({ id: agencyDossierHistory.id, dossierId: agencyDossierHistory.dossierId, action: agencyDossierHistory.action, changedBy: agencyDossierHistory.changedBy, oldValue: agencyDossierHistory.oldValue, newValue: agencyDossierHistory.newValue, details: agencyDossierHistory.details, createdAt: agencyDossierHistory.createdAt })
        .from(agencyDossierHistory).where(inArray(agencyDossierHistory.dossierId, agencyIds)).orderBy(desc(agencyDossierHistory.createdAt)).limit(80).catch(() => [])
      : Promise.resolve([]),
  ]);

  const activity = caseRows.length
    ? await db.select({ id: caseActivityLogs.id, actorRole: caseActivityLogs.actorRole, actorId: caseActivityLogs.actorId, actionType: caseActivityLogs.actionType, description: caseActivityLogs.description, createdAt: caseActivityLogs.createdAt })
      .from(caseActivityLogs).where(inArray(caseActivityLogs.caseId, caseRows.map((row) => row.id))).orderBy(desc(caseActivityLogs.createdAt)).limit(120).catch(() => [])
    : [];
  const adminIds = Array.from(new Set(activity.filter((row) => row.actorRole === "admin" && row.actorId).map((row) => row.actorId as number)));
  const admins = adminIds.length ? await db.select({ id: adminAccounts.id, email: adminAccounts.email }).from(adminAccounts).where(inArray(adminAccounts.id, adminIds)).catch(() => []) : [];
  const adminEmail = new Map(admins.map((row) => [row.id, row.email] as const));

  const extra: ExtraJournalEntry[] = [
    ...activity.map((row) => ({
      id: `case-${row.id}`, at: row.createdAt,
      actor: row.actorRole === "admin" ? (row.actorId ? adminEmail.get(row.actorId) : null) ?? ROLE_LABELS.admin : ROLE_LABELS[row.actorRole] ?? "Automatique",
      label: journalLabel(row.actionType), detail: String(row.description ?? "").trim().slice(0, 300), kind: journalKind(row.actionType),
    })),
    ...statusLogs
      .filter((row) => {
        const source = sourceOf(row.details);
        const ref = source ? `${source}_${row.recordId}` : null;
        return ref !== null && refs.includes(ref);
      })
      .map((row) => ({ id: `status-${row.id}`, at: row.createdAt, actor: row.adminEmail || ROLE_LABELS.admin, label: "Statut du dossier modifié", detail: [statusText(row.from), statusText(row.to)].filter(Boolean).join(" → "), kind: "statut" as const })),
    ...agencyHistory.map((row) => {
      const decision = /document_status/.test(row.action) ? String(row.newValue ?? "").trim() : "";
      const label = decision ? `Pièce ${VERIFICATION_LABELS[decision] ?? "modifiée"}` : journalLabel(row.action);
      const detail = row.action === "status_changed" ? [statusText(row.oldValue), statusText(row.newValue)].filter(Boolean).join(" → ") : String(row.details ?? "").trim().slice(0, 300);
      return { id: `agency-${row.id}`, at: row.createdAt, actor: row.changedBy || ROLE_LABELS.admin, label, detail, kind: journalKind(row.action, decision) };
    }),
  ];
  return buildDossierJournal(audit, privacy, 150, extra);
}
