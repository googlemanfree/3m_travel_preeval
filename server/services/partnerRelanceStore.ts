/**
 * Suivi des partenaires : réglages (agency_settings « partner_relance_settings ») et journal (table additive partner_relance_log,
 * créée au premier usage : aucune migration, aucune table existante modifiée).
 * Une ligne par geste : relance (automatique ou manuelle), réponse notée par l'équipe, alerte interne.
 */
import { eq, sql } from "drizzle-orm";
import { agencySettings } from "../../drizzle/schema";
import { EMPTY_PARTNER_HISTORY, PARTNER_OUTCOMES, sanitizePartnerRelanceSettings, type PartnerItem, type PartnerItemHistory, type PartnerOutcome, type PartnerRelanceSettings } from "../../shared/partnerRelance";
import type { getDb } from "../db";
import { rowsOf } from "./partnerConventionStore";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const PARTNER_RELANCE_SETTINGS_KEY = "partner_relance_settings";
export const PARTNER_RELANCE_AUTO_ACTOR = "Relance automatique";

export const PARTNER_RELANCE_LOG_DDL = `CREATE TABLE IF NOT EXISTS partner_relance_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  itemKey VARCHAR(60) NOT NULL,
  kind VARCHAR(24) NOT NULL,
  entry VARCHAR(16) NOT NULL,
  partnerName VARCHAR(255) NOT NULL,
  email VARCHAR(320) NULL,
  status VARCHAR(16) NOT NULL,
  step INT NULL,
  outcome VARCHAR(24) NULL,
  note VARCHAR(500) NULL,
  pausedUntil TIMESTAMP NULL,
  actor VARCHAR(320) NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_prl_item (itemKey, createdAt),
  KEY idx_prl_created (createdAt)
)`;

let ensured = false;
export async function ensurePartnerRelanceTable(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(PARTNER_RELANCE_LOG_DDL));
  ensured = true;
}
export const resetPartnerRelanceGuardForTests = () => { ensured = false; };

export async function readPartnerRelanceSettings(db: Db): Promise<PartnerRelanceSettings & { updatedBy: string | null; updatedAt: string | null }> {
  const [row] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, PARTNER_RELANCE_SETTINGS_KEY)).limit(1);
  let parsed: Record<string, unknown> = {};
  try { parsed = row?.value ? (JSON.parse(row.value) as Record<string, unknown>) : {}; } catch { /* réglage illisible : valeurs par défaut (coupées) */ }
  return { ...sanitizePartnerRelanceSettings(parsed), updatedBy: typeof parsed.updatedBy === "string" ? parsed.updatedBy : null, updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null };
}

export async function savePartnerRelanceSettings(db: Db, settings: PartnerRelanceSettings, actor: string, now = new Date()): Promise<PartnerRelanceSettings> {
  const clean = sanitizePartnerRelanceSettings(settings);
  const value = JSON.stringify({ ...clean, updatedBy: actor.slice(0, 320), updatedAt: now.toISOString() });
  const [existing] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, PARTNER_RELANCE_SETTINGS_KEY)).limit(1);
  if (existing) await db.update(agencySettings).set({ settingValue: value }).where(eq(agencySettings.settingKey, PARTNER_RELANCE_SETTINGS_KEY));
  else await db.insert(agencySettings).values({ settingKey: PARTNER_RELANCE_SETTINGS_KEY, settingValue: value });
  return clean;
}

export type PartnerLogEntry = "relance" | "reponse" | "alerte";

/** Écrit une ligne et rend son numéro. Lève une erreur si l'écriture échoue : sans trace, une relance ne doit pas partir. */
export async function insertPartnerLog(db: Db, input: {
  item: Pick<PartnerItem, "key" | "kind" | "partnerName" | "contactEmail">; entry: PartnerLogEntry; status: "sent" | "failed" | "noted";
  step?: number | null; outcome?: PartnerOutcome | null; note?: string | null; pausedUntil?: Date | null; actor: string;
}): Promise<number> {
  await ensurePartnerRelanceTable(db);
  const result = await db.execute(sql`INSERT INTO partner_relance_log (itemKey, kind, entry, partnerName, email, status, step, outcome, note, pausedUntil, actor)
    VALUES (${input.item.key.slice(0, 60)}, ${input.item.kind}, ${input.entry}, ${input.item.partnerName.slice(0, 255)}, ${input.item.contactEmail.slice(0, 320) || null}, ${input.status}, ${input.step ?? null}, ${input.outcome ?? null}, ${input.note?.slice(0, 500) || null}, ${input.pausedUntil ?? null}, ${input.actor.slice(0, 320)})`);
  const header = (Array.isArray(result) ? result[0] : result) as { insertId?: number } | undefined;
  return Number(header?.insertId ?? 0);
}

export async function markPartnerLogFailed(db: Db, id: number, reason: string): Promise<void> {
  await db.execute(sql`UPDATE partner_relance_log SET status = 'failed', note = ${reason.replace(/\s+/g, " ").slice(0, 500)} WHERE id = ${id}`);
}

export type PartnerLogRow = { id: number; itemKey: string; kind: string; entry: string; partnerName: string; email: string | null; status: string; step: number | null; outcome: string | null; note: string | null; pausedUntil: string | null; actor: string | null; createdAt: string };

const mapLog = (row: Record<string, unknown>): PartnerLogRow => ({
  id: Number(row.id), itemKey: String(row.itemKey), kind: String(row.kind), entry: String(row.entry), partnerName: String(row.partnerName ?? ""), email: row.email ? String(row.email) : null,
  status: String(row.status), step: row.step == null ? null : Number(row.step), outcome: row.outcome ? String(row.outcome) : null, note: row.note ? String(row.note) : null,
  pausedUntil: row.pausedUntil ? new Date(row.pausedUntil as string).toISOString() : null, actor: row.actor ? String(row.actor) : null, createdAt: new Date(row.createdAt as string).toISOString(),
});

export async function listPartnerLog(db: Db, options: { itemKey?: string | null; limit?: number } = {}): Promise<PartnerLogRow[]> {
  await ensurePartnerRelanceTable(db);
  const limit = Math.min(200, Math.max(1, options.limit ?? 60));
  const where = options.itemKey ? sql`itemKey = ${options.itemKey}` : sql`entry <> 'alerte'`;
  return rowsOf(await db.execute(sql`SELECT * FROM partner_relance_log WHERE ${where} ORDER BY createdAt DESC, id DESC LIMIT ${limit}`)).map(mapLog);
}

/**
 * Historique d'une ligne : relances depuis le début de l'attente (`clockFrom`), et dernière réponse notée, qui garde sa pause
 * même si un nouveau profil est présenté entre-temps (un « stop » reste un « stop »).
 */
export function historyFromLog(rowsNewestFirst: PartnerLogRow[], clockFrom: Date): PartnerItemHistory & { alertedAt: Date | null } {
  const inWindow = (row: PartnerLogRow) => new Date(row.createdAt).getTime() >= clockFrom.getTime() - 1000;
  const relances = rowsNewestFirst.filter((row) => row.entry === "relance" && inWindow(row));
  const sent = relances.filter((row) => row.status === "sent");
  const answer = rowsNewestFirst.find((row) => row.entry === "reponse" && row.outcome && (PARTNER_OUTCOMES as readonly string[]).includes(row.outcome));
  const alert = rowsNewestFirst.find((row) => row.entry === "alerte" && inWindow(row));
  return {
    ...EMPTY_PARTNER_HISTORY,
    sent: sent.length,
    failed: relances.filter((row) => row.status === "failed").length,
    lastSentAt: sent[0] ? new Date(sent[0].createdAt) : null,
    pausedUntil: answer?.pausedUntil ? new Date(answer.pausedUntil) : null,
    lastOutcome: answer ? { outcome: answer.outcome as PartnerOutcome, note: answer.note, at: new Date(answer.createdAt), by: answer.actor } : null,
    alertedAt: alert ? new Date(alert.createdAt) : null,
  };
}

export async function loadPartnerHistories(db: Db, items: PartnerItem[]): Promise<Map<string, ReturnType<typeof historyFromLog>>> {
  await ensurePartnerRelanceTable(db);
  const result = new Map<string, ReturnType<typeof historyFromLog>>();
  if (!items.length) return result;
  const rows = rowsOf(await db.execute(sql`SELECT * FROM partner_relance_log WHERE itemKey IN (${sql.join(items.map((item) => sql`${item.key}`), sql`, `)}) ORDER BY createdAt DESC, id DESC`)).map(mapLog);
  for (const item of items) result.set(item.key, historyFromLog(rows.filter((row) => row.itemKey === item.key), item.clockFrom));
  return result;
}
