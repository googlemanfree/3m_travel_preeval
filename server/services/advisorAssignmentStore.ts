/**
 * Règles d'affectation automatique (pays × procédure × capacité, par conseiller) et réglage « affectation automatique quotidienne ».
 * Tables additives créées au premier usage : aucune migration manuelle, admin_accounts n'est pas modifiée.
 *
 * L'écriture d'une affectation est conditionnelle (« seulement si le dossier n'a toujours pas de responsable ») :
 * un dossier confié entre l'aperçu et l'application, ou confié à la main, n'est jamais réaffecté.
 */
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { agencyDossiers, applications } from "../../drizzle/schema";
import { normalizeAssignmentRule, type AssignmentProposal } from "../../shared/autoAssignment";
import type { ProcedureKind } from "../../shared/procedureKind";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const ADVISOR_ASSIGNMENT_RULES_DDL = `CREATE TABLE IF NOT EXISTS advisor_assignment_rules (
  adminAccountId INT NOT NULL PRIMARY KEY,
  countries TEXT NULL,
  procedures TEXT NULL,
  maxOpen INT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  updatedBy VARCHAR(320) NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
)`;

export const ADVISOR_ASSIGNMENT_SETTINGS_DDL = `CREATE TABLE IF NOT EXISTS advisor_assignment_settings (
  id TINYINT NOT NULL PRIMARY KEY,
  autoEnabled TINYINT(1) NOT NULL DEFAULT 0,
  updatedBy VARCHAR(320) NULL,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
)`;

let ensured = false;
export async function ensureAdvisorAssignmentTables(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(ADVISOR_ASSIGNMENT_RULES_DDL));
  await db.execute(sql.raw(ADVISOR_ASSIGNMENT_SETTINGS_DDL));
  ensured = true;
}
export function resetAdvisorAssignmentTablesForTests() { ensured = false; }

const rowsOf = (result: unknown): Array<Record<string, unknown>> => {
  const first = Array.isArray(result) ? result[0] : result;
  return Array.isArray(first) ? (first as Array<Record<string, unknown>>) : [];
};
const parseList = (value: unknown): string[] => {
  try { const parsed = JSON.parse(String(value ?? "[]")); return Array.isArray(parsed) ? parsed.map(String) : []; } catch { return []; }
};

export type StoredAssignmentRule = { adminAccountId: number; countries: string[]; procedures: ProcedureKind[]; maxOpen: number | null; active: boolean; updatedBy: string | null; updatedAt: string | null };

export async function listAssignmentRules(db: Db): Promise<Map<number, StoredAssignmentRule>> {
  await ensureAdvisorAssignmentTables(db);
  const map = new Map<number, StoredAssignmentRule>();
  for (const row of rowsOf(await db.execute(sql`SELECT adminAccountId, countries, procedures, maxOpen, active, updatedBy, updatedAt FROM advisor_assignment_rules`))) {
    const clean = normalizeAssignmentRule({ countries: parseList(row.countries), procedures: parseList(row.procedures), maxOpen: row.maxOpen });
    map.set(Number(row.adminAccountId), { adminAccountId: Number(row.adminAccountId), ...clean, active: Number(row.active) === 1, updatedBy: row.updatedBy ? String(row.updatedBy) : null, updatedAt: row.updatedAt ? new Date(row.updatedAt as string).toISOString() : null });
  }
  return map;
}

/** `rule` null retire la règle : le conseiller ne reçoit plus d'affectation automatique (ses dossiers restent les siens). */
export async function saveAssignmentRule(db: Db, adminAccountId: number, rule: { countries: string[]; procedures: string[]; maxOpen?: number | null; active: boolean } | null, updatedBy: string): Promise<void> {
  await ensureAdvisorAssignmentTables(db);
  if (rule === null) { await db.execute(sql`DELETE FROM advisor_assignment_rules WHERE adminAccountId = ${adminAccountId}`); return; }
  const clean = normalizeAssignmentRule(rule);
  await db.execute(sql`INSERT INTO advisor_assignment_rules (adminAccountId, countries, procedures, maxOpen, active, updatedBy)
    VALUES (${adminAccountId}, ${JSON.stringify(clean.countries)}, ${JSON.stringify(clean.procedures)}, ${clean.maxOpen}, ${rule.active ? 1 : 0}, ${updatedBy.slice(0, 320)})
    ON DUPLICATE KEY UPDATE countries = VALUES(countries), procedures = VALUES(procedures), maxOpen = VALUES(maxOpen), active = VALUES(active), updatedBy = VALUES(updatedBy)`);
}

export async function getAutoAssignmentSetting(db: Db): Promise<{ autoEnabled: boolean; updatedBy: string | null; updatedAt: string | null }> {
  await ensureAdvisorAssignmentTables(db);
  const [row] = rowsOf(await db.execute(sql`SELECT autoEnabled, updatedBy, updatedAt FROM advisor_assignment_settings WHERE id = 1 LIMIT 1`));
  return { autoEnabled: Number(row?.autoEnabled ?? 0) === 1, updatedBy: row?.updatedBy ? String(row.updatedBy) : null, updatedAt: row?.updatedAt ? new Date(row.updatedAt as string).toISOString() : null };
}

export async function setAutoAssignmentSetting(db: Db, autoEnabled: boolean, updatedBy: string): Promise<void> {
  await ensureAdvisorAssignmentTables(db);
  await db.execute(sql`INSERT INTO advisor_assignment_settings (id, autoEnabled, updatedBy) VALUES (1, ${autoEnabled ? 1 : 0}, ${updatedBy.slice(0, 320)})
    ON DUPLICATE KEY UPDATE autoEnabled = VALUES(autoEnabled), updatedBy = VALUES(updatedBy)`);
}

const affected = (result: unknown) => Number(((Array.isArray(result) ? result[0] : result) as { affectedRows?: number } | undefined)?.affectedRows ?? 0);

/**
 * Écrit une affectation proposée, seulement si le dossier n'a toujours pas de responsable.
 * Renvoie false si le dossier a été confié entre-temps (il est alors laissé tel quel).
 */
export async function writeProposedAssignment(db: Db, proposal: Pick<AssignmentProposal, "ref" | "advisorEmail">): Promise<boolean> {
  const match = /^(online|agency)_(\d+)$/.exec(proposal.ref);
  if (!match) return false;
  const id = Number(match[2]);
  const email = proposal.advisorEmail.trim().toLowerCase();
  if (match[1] === "online") {
    return affected(await db.update(applications).set({ adminAssignedTo: email }).where(and(eq(applications.id, id), or(isNull(applications.adminAssignedTo), eq(applications.adminAssignedTo, ""))))) > 0;
  }
  return affected(await db.update(agencyDossiers).set({ assignedToAdmin: email }).where(and(eq(agencyDossiers.id, id), or(isNull(agencyDossiers.assignedToAdmin), eq(agencyDossiers.assignedToAdmin, ""))))) > 0;
}
