import { and, desc, inArray, isNull, sql } from "drizzle-orm";
import { agencyDossiers, applications, candidates } from "../../drizzle/schema";
import { adminNotificationLink, resolveAdminNotificationTarget, type AdminNotificationLink } from "../../shared/adminNotificationLinks";
import type { getDb } from "../db";
import { logger } from "../_core/logger";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/**
 * Compte candidat → dossier à ouvrir depuis la cloche.
 * Le dossier le plus récent du compte (candidature en ligne rattachée, ou dossier agence au même e-mail, sans tenir compte
 * de la casse) ; sinon la fiche du compte lui-même. Les dossiers mis à la corbeille sont ignorés.
 */
export async function resolveAccountDossierRefs(db: Db, accountIds: number[]): Promise<Map<number, string>> {
  const result = new Map<number, string>();
  const ids = Array.from(new Set(accountIds.filter((id) => Number.isInteger(id) && id > 0))).slice(0, 100);
  if (ids.length === 0) return result;
  const best = new Map<number, { ref: string; at: number }>();
  const keep = (accountId: number, ref: string, createdAt: Date | string | null) => {
    const at = createdAt ? new Date(createdAt).getTime() : 0;
    const current = best.get(accountId);
    if (!current || at > current.at) best.set(accountId, { ref, at });
  };

  const apps = await db
    .select({ id: applications.id, candidateId: applications.candidateId, createdAt: applications.createdAt })
    .from(applications)
    .where(and(inArray(applications.candidateId, ids), isNull(applications.deletedAt)))
    .orderBy(desc(applications.createdAt))
    .limit(500);
  for (const row of apps) if (row.candidateId) keep(row.candidateId, `online_${row.id}`, row.createdAt);

  const accounts = await db.select({ id: candidates.id, email: candidates.email }).from(candidates).where(inArray(candidates.id, ids)).limit(100);
  const emailToAccount = new Map(accounts.filter((a) => a.email).map((a) => [String(a.email).trim().toLowerCase(), a.id]));
  if (emailToAccount.size > 0) {
    const dossiers = await db
      .select({ id: agencyDossiers.id, email: agencyDossiers.email, createdAt: agencyDossiers.createdAt })
      .from(agencyDossiers)
      .where(and(isNull(agencyDossiers.deletedAt), sql`LOWER(TRIM(${agencyDossiers.email})) IN (${sql.join(Array.from(emailToAccount.keys()).map((email) => sql`${email}`), sql`, `)})`))
      .limit(500);
    for (const row of dossiers) {
      const accountId = emailToAccount.get(String(row.email ?? "").trim().toLowerCase());
      if (accountId) keep(accountId, `agency_${row.id}`, row.createdAt);
    }
  }

  for (const id of ids) result.set(id, best.get(id)?.ref ?? `account_${id}`);
  return result;
}

/** Ajoute `link` (adresse + libellé) à chaque notification de la cloche. Ne fait jamais échouer la liste. */
export async function withAdminNotificationLinks<T extends { type: string; title: string; relatedId: string | null }>(db: Db, rows: T[]): Promise<Array<T & { link: AdminNotificationLink }>> {
  const targets = rows.map((row) => resolveAdminNotificationTarget(row));
  let accountRefs = new Map<number, string>();
  const accountIds = targets.flatMap((target) => (target.kind === "account" ? [target.accountId] : []));
  if (accountIds.length > 0) {
    try {
      accountRefs = await resolveAccountDossierRefs(db, accountIds);
    } catch (error) {
      logger.error("admin_notifications.link_resolution_failed", { count: accountIds.length }, error);
    }
  }
  return rows.map((row, index) => {
    const target = targets[index];
    if (target.kind === "account") {
      const ref = accountRefs.get(target.accountId) ?? `account_${target.accountId}`;
      return { ...row, link: { href: `/admin?open=${ref}`, label: "Ouvrir le dossier" } };
    }
    return { ...row, link: adminNotificationLink(target) };
  });
}
