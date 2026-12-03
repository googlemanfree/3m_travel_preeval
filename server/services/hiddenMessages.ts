/**
 * Messages masqués côté candidat (envoyés par erreur, tests) : liste d'identifiants stockée dans agency_settings
 * (une ligne par candidat, aucune migration). Rien n'est supprimé : l'équipe voit toujours le message, avec la mention « masqué ».
 */
import { eq } from "drizzle-orm";
import { agencySettings } from "../../drizzle/schema";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const hiddenMessagesKey = (candidateId: number) => `hidden_candidate_messages:${candidateId}`;

export type HiddenMessageEntry = { id: number; hiddenAt: string; hiddenBy: string; reason: string };

export function parseHiddenMessages(raw: string | null | undefined): HiddenMessageEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry) => entry && Number.isInteger(entry.id))
      .map((entry) => ({ id: Number(entry.id), hiddenAt: String(entry.hiddenAt ?? ""), hiddenBy: String(entry.hiddenBy ?? ""), reason: String(entry.reason ?? "") }));
  } catch {
    return [];
  }
}

export async function loadHiddenMessageIds(db: Db, candidateId: number): Promise<Set<number>> {
  const [row] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, hiddenMessagesKey(candidateId))).limit(1);
  return new Set(parseHiddenMessages(row?.value).map((entry) => entry.id));
}

/** Masque ou réaffiche un message (idempotent). Renvoie la liste à jour. */
export async function setMessageHidden(db: Db, input: { candidateId: number; messageId: number; hidden: boolean; adminEmail: string; reason: string }, now = new Date()): Promise<HiddenMessageEntry[]> {
  const key = hiddenMessagesKey(input.candidateId);
  const [row] = await db.select({ id: agencySettings.id, value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
  const current = parseHiddenMessages(row?.value).filter((entry) => entry.id !== input.messageId);
  const next = input.hidden ? [...current, { id: input.messageId, hiddenAt: now.toISOString(), hiddenBy: input.adminEmail, reason: input.reason.slice(0, 200) }] : current;
  const settingValue = JSON.stringify(next);
  if (row) await db.update(agencySettings).set({ settingValue, updatedAt: now }).where(eq(agencySettings.id, row.id));
  else if (next.length) await db.insert(agencySettings).values({ settingKey: key, settingValue });
  return next;
}
