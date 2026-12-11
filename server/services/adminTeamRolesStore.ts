/**
 * Rôles d'équipe (conseiller, vérificateur, direction) : une ligne par compte administrateur.
 * Table additive créée au premier usage : aucune migration manuelle, admin_accounts n'est pas modifiée.
 * Pas de ligne = « Non attribué » = accès inchangés (voir shared/adminTeamRoles.ts).
 */
import { sql } from "drizzle-orm";
import type { getDb } from "../db";
import { isAdminTeamRole, type AdminTeamRole } from "../../shared/adminTeamRoles";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const ADMIN_TEAM_ROLES_DDL = `CREATE TABLE IF NOT EXISTS admin_team_roles (
  adminAccountId INT NOT NULL PRIMARY KEY,
  teamRole VARCHAR(20) NOT NULL,
  assignedBy VARCHAR(320) NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
)`;

let ensured = false;
export async function ensureAdminTeamRolesTable(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(ADMIN_TEAM_ROLES_DDL));
  ensured = true;
}

const rowsOf = (result: unknown): Array<Record<string, unknown>> => {
  const first = Array.isArray(result) ? result[0] : result;
  return Array.isArray(first) ? (first as Array<Record<string, unknown>>) : [];
};

/** Cache court : la vérification de permission ne coûte pas une requête à chaque clic. Vidé à chaque attribution. */
const CACHE_MS = 30_000;
const cache = new Map<number, { role: AdminTeamRole | null; at: number }>();

export function resetAdminTeamRolesForTests() { ensured = false; cache.clear(); }

export async function getAdminTeamRole(db: Db, adminAccountId: number, now: number = Date.now()): Promise<AdminTeamRole | null> {
  const hit = cache.get(adminAccountId);
  if (hit && now - hit.at < CACHE_MS) return hit.role;
  await ensureAdminTeamRolesTable(db);
  const [row] = rowsOf(await db.execute(sql`SELECT teamRole FROM admin_team_roles WHERE adminAccountId = ${adminAccountId} LIMIT 1`));
  const role = isAdminTeamRole(row?.teamRole) ? row.teamRole : null;
  cache.set(adminAccountId, { role, at: now });
  return role;
}

export async function listAdminTeamRoles(db: Db): Promise<Map<number, { role: AdminTeamRole; assignedBy: string | null; updatedAt: string | null }>> {
  await ensureAdminTeamRolesTable(db);
  const rows = rowsOf(await db.execute(sql`SELECT adminAccountId, teamRole, assignedBy, updatedAt FROM admin_team_roles`));
  const map = new Map<number, { role: AdminTeamRole; assignedBy: string | null; updatedAt: string | null }>();
  for (const row of rows) {
    if (!isAdminTeamRole(row.teamRole)) continue;
    map.set(Number(row.adminAccountId), { role: row.teamRole, assignedBy: row.assignedBy ? String(row.assignedBy) : null, updatedAt: row.updatedAt ? new Date(row.updatedAt as string).toISOString() : null });
  }
  return map;
}

/** `role` null retire le rôle (retour à « Non attribué »). */
export async function setAdminTeamRole(db: Db, adminAccountId: number, role: AdminTeamRole | null, assignedBy: string): Promise<void> {
  await ensureAdminTeamRolesTable(db);
  if (role === null) await db.execute(sql`DELETE FROM admin_team_roles WHERE adminAccountId = ${adminAccountId}`);
  else await db.execute(sql`INSERT INTO admin_team_roles (adminAccountId, teamRole, assignedBy) VALUES (${adminAccountId}, ${role}, ${assignedBy.slice(0, 320)}) ON DUPLICATE KEY UPDATE teamRole = VALUES(teamRole), assignedBy = VALUES(assignedBy)`);
  cache.delete(adminAccountId);
}

/** Journal des accès : une même lecture n'est inscrite qu'une fois par fenêtre (mémoire du serveur, sans écriture). */
const recentAccess = new Map<string, number>();
export function shouldLogAccess(key: string, windowMs: number, now: number = Date.now()): boolean {
  const last = recentAccess.get(key);
  if (last !== undefined && now - last < windowMs) return false;
  recentAccess.set(key, now);
  if (recentAccess.size > 5000) {
    for (const [entry, at] of Array.from(recentAccess)) if (now - at >= windowMs) recentAccess.delete(entry);
  }
  return true;
}
export function resetAccessLogWindowForTests() { recentAccess.clear(); }
