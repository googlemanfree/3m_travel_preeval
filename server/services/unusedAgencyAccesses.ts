/**
 * Accès ouverts par l'agence que le client n'a pas encore finalisés : le mot de passe provisoire (candidate_password_change:<id>)
 * est toujours en attente de remplacement. Lecture seule ; aucun mot de passe n'est lu ni renvoyé (il n'est de toute façon pas conservé en clair).
 */
import { and, desc, gte, inArray, isNull, like, ne } from "drizzle-orm";
import { agencySettings, candidates } from "../../drizzle/schema";
import { candidateLoginEvents } from "../../drizzle/remoteSupportSchema";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const PREFIX = "candidate_password_change:";

export type UnusedAccess = {
  candidateId: number; ref: string; fullName: string; email: string; phone: string;
  openedAt: string; expiresAt: string; expired: boolean; daysSinceOpened: number; openedBy: string;
  /** Le client s'est déjà connecté avec le mot de passe provisoire sans en choisir un nouveau. */
  connectedWithoutChoosing: boolean;
};

export async function loadUnusedAgencyAccesses(db: Db, now: Date = new Date()): Promise<UnusedAccess[]> {
  const settings = await db.select({ settingKey: agencySettings.settingKey, settingValue: agencySettings.settingValue }).from(agencySettings)
    .where(and(like(agencySettings.settingKey, `${PREFIX}%`), ne(agencySettings.settingValue, ""))).limit(2000);
  const pending = new Map<number, { setAt: string; expiresAt: string; by: string }>();
  for (const row of settings) {
    const id = Number(row.settingKey.slice(PREFIX.length));
    if (!Number.isInteger(id) || id <= 0) continue;
    try {
      const value = JSON.parse(row.settingValue ?? "") as { setAt?: string; expiresAt?: string; by?: string };
      if (value.setAt && value.expiresAt) pending.set(id, { setAt: value.setAt, expiresAt: value.expiresAt, by: value.by ?? "" });
    } catch { /* entrée illisible : ignorée */ }
  }
  if (pending.size === 0) return [];
  const ids = Array.from(pending.keys());
  const accounts = await db.select({ id: candidates.id, fullName: candidates.fullName, email: candidates.email, phone: candidates.phone }).from(candidates).where(and(inArray(candidates.id, ids), isNull(candidates.deletedAt)));
  const earliest = new Date(Math.min(...Array.from(pending.values()).map((value) => new Date(value.setAt).getTime())));
  const logins = await db.select({ candidateId: candidateLoginEvents.candidateId, createdAt: candidateLoginEvents.createdAt }).from(candidateLoginEvents)
    .where(and(inArray(candidateLoginEvents.candidateId, ids), gte(candidateLoginEvents.createdAt, earliest))).orderBy(desc(candidateLoginEvents.createdAt)).limit(5000);
  return accounts.map((account) => {
    const requirement = pending.get(account.id)!;
    const opened = new Date(requirement.setAt);
    return {
      candidateId: account.id, ref: `account_${account.id}`, fullName: account.fullName, email: account.email, phone: account.phone ?? "",
      openedAt: requirement.setAt, expiresAt: requirement.expiresAt, expired: new Date(requirement.expiresAt).getTime() < now.getTime(),
      daysSinceOpened: Math.max(0, Math.floor((now.getTime() - opened.getTime()) / 86_400_000)), openedBy: requirement.by,
      connectedWithoutChoosing: logins.some((login) => login.candidateId === account.id && new Date(login.createdAt).getTime() >= opened.getTime()),
    };
  }).sort((a, b) => new Date(a.openedAt).getTime() - new Date(b.openedAt).getTime());
}
