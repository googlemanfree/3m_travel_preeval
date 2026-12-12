/**
 * Relances automatiques : réglages (agency_settings « auto_relance_settings ») et journal des relances (table additive
 * candidate_relance_log, créée au premier usage : aucune migration, aucune table existante modifiée).
 * Une ligne par canal et par relance : envoyée, non envoyée (avec la raison) ou en échec. `eventRef` regroupe l'e-mail et le
 * WhatsApp d'une même relance : le plafond hebdomadaire compte les relances, pas les messages.
 */
import { eq, sql } from "drizzle-orm";
import { agencySettings, candidateNotificationPrefs } from "../../drizzle/schema";
import { sanitizeRelanceSettings, type RelanceChannel, type RelanceKind, type RelancePrefs, type RelanceSettings, type RelanceSkipReason } from "../../shared/autoRelance";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const RELANCE_SETTINGS_KEY = "auto_relance_settings";

export const RELANCE_LOG_DDL = `CREATE TABLE IF NOT EXISTS candidate_relance_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(320) NOT NULL,
  candidateId INT NULL,
  kind VARCHAR(24) NOT NULL,
  channel VARCHAR(16) NOT NULL,
  status VARCHAR(16) NOT NULL,
  reason VARCHAR(40) NULL,
  eventRef VARCHAR(120) NOT NULL,
  detail VARCHAR(255) NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_crl_email_created (email, createdAt),
  KEY idx_crl_created (createdAt)
)`;

let ensured = false;
export async function ensureRelanceLogTable(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(RELANCE_LOG_DDL));
  ensured = true;
}
export const resetRelanceLogGuardForTests = () => { ensured = false; };

const rowsOf = (result: unknown): Array<Record<string, unknown>> => {
  const first = Array.isArray(result) ? result[0] : result;
  return Array.isArray(first) ? (first as Array<Record<string, unknown>>) : [];
};

export async function readRelanceSettings(db: Db): Promise<RelanceSettings & { updatedBy: string | null; updatedAt: string | null }> {
  try {
    const [row] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, RELANCE_SETTINGS_KEY)).limit(1);
    const parsed = row?.value ? (JSON.parse(row.value) as Record<string, unknown>) : {};
    return { ...sanitizeRelanceSettings(parsed), updatedBy: typeof parsed.updatedBy === "string" ? parsed.updatedBy : null, updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null };
  } catch {
    return { ...sanitizeRelanceSettings({}), updatedBy: null, updatedAt: null };
  }
}

export async function saveRelanceSettings(db: Db, settings: RelanceSettings, actor: string, now = new Date()): Promise<RelanceSettings> {
  const clean = sanitizeRelanceSettings(settings);
  const value = JSON.stringify({ ...clean, updatedBy: actor.slice(0, 320), updatedAt: now.toISOString() });
  const [existing] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, RELANCE_SETTINGS_KEY)).limit(1);
  if (existing) await db.update(agencySettings).set({ settingValue: value }).where(eq(agencySettings.settingKey, RELANCE_SETTINGS_KEY));
  else await db.insert(agencySettings).values({ settingKey: RELANCE_SETTINGS_KEY, settingValue: value });
  return clean;
}

/** Préférences de notification du candidat ; null si aucune n'est enregistrée ou si la lecture échoue (envoi par défaut, comme ailleurs). */
export async function readRelancePrefs(db: Db, candidateId: number | null | undefined): Promise<RelancePrefs> {
  if (!candidateId) return null;
  try {
    const [prefs] = await db.select({ emailEnabled: candidateNotificationPrefs.emailEnabled, whatsappOptIn: candidateNotificationPrefs.whatsappOptIn, quietFrom: candidateNotificationPrefs.quietFrom, quietTo: candidateNotificationPrefs.quietTo }).from(candidateNotificationPrefs).where(eq(candidateNotificationPrefs.candidateId, candidateId)).limit(1);
    return prefs ?? null;
  } catch {
    return null;
  }
}

/** Relances (et non messages) envoyées à cette adresse sur les 7 derniers jours, tous types confondus. */
export async function countRelancesLast7Days(db: Db, email: string, now = new Date()): Promise<number> {
  await ensureRelanceLogTable(db);
  const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const rows = rowsOf(await db.execute(sql`SELECT COUNT(DISTINCT eventRef) AS n FROM candidate_relance_log WHERE email = ${email.trim().toLowerCase()} AND status = 'sent' AND createdAt >= ${since}`));
  return Number(rows[0]?.n ?? 0) || 0;
}

/** Relances d'un type envoyées à cette adresse depuis une date (tous canaux, une relance = un eventRef), et la plus récente. */
export async function relanceEventsSince(db: Db, email: string, kind: RelanceKind, since: Date): Promise<{ count: number; lastAt: Date | null }> {
  await ensureRelanceLogTable(db);
  const rows = rowsOf(await db.execute(sql`SELECT COUNT(DISTINCT eventRef) AS n, MAX(createdAt) AS lastAt FROM candidate_relance_log WHERE email = ${email.trim().toLowerCase()} AND kind = ${kind} AND status = 'sent' AND createdAt > ${since}`));
  const lastAt = rows[0]?.lastAt ? new Date(rows[0].lastAt as string) : null;
  return { count: Number(rows[0]?.n ?? 0) || 0, lastAt: lastAt && Number.isFinite(lastAt.getTime()) ? lastAt : null };
}

export type RelanceLogInput = {
  email: string;
  candidateId?: number | null;
  kind: RelanceKind;
  channel: RelanceChannel;
  status: "sent" | "skipped" | "failed";
  reason?: RelanceSkipReason | null;
  eventRef: string;
  detail?: string | null;
};

/** Écrit une ligne du journal ; ne fait jamais échouer une relance. */
export async function logRelance(db: Db, entry: RelanceLogInput): Promise<void> {
  try {
    await ensureRelanceLogTable(db);
    await db.execute(sql`INSERT INTO candidate_relance_log (email, candidateId, kind, channel, status, reason, eventRef, detail)
      VALUES (${entry.email.trim().toLowerCase().slice(0, 320)}, ${entry.candidateId ?? null}, ${entry.kind}, ${entry.channel}, ${entry.status}, ${entry.reason ?? null}, ${entry.eventRef.slice(0, 120)}, ${entry.detail ? entry.detail.replace(/[\r\n\t]+/g, " ").slice(0, 255) : null})`);
  } catch (error) {
    console.warn("[relances] journal indisponible :", error instanceof Error ? error.message : error);
  }
}

export type RelanceLogRow = { id: number; email: string; candidateId: number | null; kind: string; channel: string; status: string; reason: string | null; eventRef: string; detail: string | null; createdAt: string };

export async function listRelanceJournal(db: Db, filters: { days: number; email?: string | null; kind?: RelanceKind | null; status?: "sent" | "skipped" | "failed" | null; limit?: number; now?: Date }): Promise<RelanceLogRow[]> {
  await ensureRelanceLogTable(db);
  const since = new Date((filters.now ?? new Date()).getTime() - filters.days * 24 * 60 * 60 * 1000);
  const conditions = [sql`createdAt >= ${since}`];
  if (filters.email) conditions.push(sql`email = ${filters.email.trim().toLowerCase()}`);
  if (filters.kind) conditions.push(sql`kind = ${filters.kind}`);
  if (filters.status) conditions.push(sql`status = ${filters.status}`);
  const limit = Math.min(500, Math.max(1, filters.limit ?? 100));
  const rows = rowsOf(await db.execute(sql`SELECT id, email, candidateId, kind, channel, status, reason, eventRef, detail, createdAt FROM candidate_relance_log WHERE ${sql.join(conditions, sql` AND `)} ORDER BY createdAt DESC, id DESC LIMIT ${limit}`));
  return rows.map((row) => ({
    id: Number(row.id), email: String(row.email ?? ""), candidateId: row.candidateId === null || row.candidateId === undefined ? null : Number(row.candidateId),
    kind: String(row.kind ?? ""), channel: String(row.channel ?? ""), status: String(row.status ?? ""), reason: row.reason ? String(row.reason) : null,
    eventRef: String(row.eventRef ?? ""), detail: row.detail ? String(row.detail) : null, createdAt: row.createdAt ? new Date(row.createdAt as string).toISOString() : "",
  }));
}

export async function relanceJournalStats(db: Db, days: number, now = new Date()): Promise<Array<{ kind: string; channel: string; status: string; count: number }>> {
  await ensureRelanceLogTable(db);
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const rows = rowsOf(await db.execute(sql`SELECT kind, channel, status, COUNT(*) AS n FROM candidate_relance_log WHERE createdAt >= ${since} GROUP BY kind, channel, status`));
  return rows.map((row) => ({ kind: String(row.kind ?? ""), channel: String(row.channel ?? ""), status: String(row.status ?? ""), count: Number(row.n ?? 0) || 0 }));
}
