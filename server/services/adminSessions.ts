/**
 * Plusieurs sessions simultanées par administrateur.
 *
 * Avant : un seul jeton par compte (adminAccounts.sessionToken). Chaque connexion, renouvellement ou ouverture depuis une autre fenêtre,
 * un autre appareil ou l'aperçu invalidait la session précédente : celle-ci se déconnectait au prochain rafraîchissement (toutes les
 * 30 secondes sur plusieurs écrans), puis la reconnexion déconnectait l'autre à son tour.
 *
 * Désormais : le jeton le plus récent reste dans adminAccounts.sessionToken, et les jetons remplacés restent valables jusqu'à leur
 * propre échéance (24 h), dans la limite de MAX_PREVIOUS_SESSIONS par compte. Stockage : agency_settings, sans migration.
 * Un changement ou une réinitialisation de mot de passe, « déconnecter partout » et la déconnexion d'une session les révoquent.
 */

import crypto from "node:crypto";
import { and, eq, inArray, like } from "drizzle-orm";
import { agencySettings } from "../../drizzle/schema";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const MAX_PREVIOUS_SESSIONS = 5;
const TOKEN_PREFIX = "admin_session_token:";
const LIST_PREFIX = "admin_sessions:";

const hashToken = (token: string): string => crypto.createHash("sha256").update(token).digest("hex");
const parse = <T,>(value: string | null | undefined): T | null => {
  try {
    return value ? (JSON.parse(value) as T) : null;
  } catch {
    return null;
  }
};

async function upsert(db: Db, key: string, value: string): Promise<void> {
  const [existing] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
  if (existing) await db.update(agencySettings).set({ settingValue: value }).where(eq(agencySettings.id, existing.id));
  else await db.insert(agencySettings).values({ settingKey: key, settingValue: value });
}

/** Garde un jeton valable après son remplacement par un plus récent. */
export async function keepSession(db: Db, adminId: number, token: string, expiresAt: Date): Promise<void> {
  if (!token || expiresAt.getTime() <= Date.now()) return;
  const hash = hashToken(token);
  await upsert(db, `${TOKEN_PREFIX}${hash}`, JSON.stringify({ adminId, expiresAt: expiresAt.toISOString() }));
  const listKey = `${LIST_PREFIX}${adminId}`;
  const [row] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, listKey)).limit(1);
  const previous = (parse<string[]>(row?.value) ?? []).filter((item) => item !== hash);
  const next = [hash, ...previous];
  const dropped = next.slice(MAX_PREVIOUS_SESSIONS);
  if (dropped.length > 0) await db.delete(agencySettings).where(inArray(agencySettings.settingKey, dropped.map((item) => `${TOKEN_PREFIX}${item}`)));
  await upsert(db, listKey, JSON.stringify(next.slice(0, MAX_PREVIOUS_SESSIONS)));
}

/** Avant d'écraser le jeton principal d'un compte : l'ancien reste valable s'il n'est pas échu. */
export async function keepPreviousPrimary(db: Db, admin: { id: number; sessionToken?: string | null; sessionExpiresAt?: Date | string | null }): Promise<void> {
  if (!admin.sessionToken || !admin.sessionExpiresAt) return;
  await keepSession(db, admin.id, admin.sessionToken, new Date(admin.sessionExpiresAt)).catch((error) => console.warn("[adminSessions] ancienne session non conservée", error instanceof Error ? error.message : error));
}

export async function findKeptSession(db: Db, token: string): Promise<{ adminId: number; expiresAt: Date } | null> {
  if (!token) return null;
  const [row] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, `${TOKEN_PREFIX}${hashToken(token)}`)).limit(1);
  const record = parse<{ adminId: number; expiresAt: string }>(row?.value);
  if (!record || !Number.isInteger(record.adminId)) return null;
  const expiresAt = new Date(record.expiresAt);
  return Number.isFinite(expiresAt.getTime()) ? { adminId: record.adminId, expiresAt } : null;
}

export async function revokeKeptSession(db: Db, token: string): Promise<void> {
  if (!token) return;
  await db.delete(agencySettings).where(eq(agencySettings.settingKey, `${TOKEN_PREFIX}${hashToken(token)}`));
}

/** Révoque toutes les sessions conservées d'un compte (mot de passe changé ou réinitialisé, « déconnecter partout »). */
export async function revokeAllKeptSessions(db: Db, adminId: number): Promise<void> {
  const listKey = `${LIST_PREFIX}${adminId}`;
  const [row] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, listKey)).limit(1);
  const hashes = parse<string[]>(row?.value) ?? [];
  if (hashes.length > 0) await db.delete(agencySettings).where(inArray(agencySettings.settingKey, hashes.map((hash) => `${TOKEN_PREFIX}${hash}`)));
  await db.delete(agencySettings).where(and(eq(agencySettings.settingKey, listKey), like(agencySettings.settingKey, `${LIST_PREFIX}%`)));
}
