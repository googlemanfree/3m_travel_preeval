/**
 * Journal partagé des relances WhatsApp : « relancé le … par … » (évite qu'un candidat soit relancé deux fois par deux conseillers).
 * Stocké dans agency_settings (« relance:<référence> »), sans migration. Aucun contenu de message n'est conservé.
 */
import { inArray } from "drizzle-orm";
import { agencySettings } from "../../drizzle/schema";
import type { getDb } from "../db";
import { writeDraftSetting } from "./documentDrafts";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export type RelanceEntry = { at: string; action: string; by: string; channel?: "whatsapp" | "email" };
const keyOf = (ref: string) => `relance:${ref}`;
/** Références de dossier, plus « study_<id> » pour une candidature études (relance de l'établissement). */
export const isValidCandidateRef = (ref: string) => /^(online|agency|account|evaluation|study)_\d{1,10}$/.test(ref);

export async function readRelanceLog(db: Db, refs: string[]): Promise<Record<string, RelanceEntry>> {
  const valid = Array.from(new Set(refs.filter(isValidCandidateRef))).slice(0, 200);
  if (!valid.length) return {};
  const rows = await db.select({ settingKey: agencySettings.settingKey, settingValue: agencySettings.settingValue }).from(agencySettings).where(inArray(agencySettings.settingKey, valid.map(keyOf)));
  const result: Record<string, RelanceEntry> = {};
  for (const row of rows) {
    try {
      const value = JSON.parse(row.settingValue ?? "") as Partial<RelanceEntry>;
      if (value.at) result[row.settingKey.slice("relance:".length)] = { at: value.at, action: value.action ?? "", by: value.by ?? "", ...(value.channel === "email" || value.channel === "whatsapp" ? { channel: value.channel } : {}) };
    } catch { /* entrée illisible : ignorée */ }
  }
  return result;
}

export async function recordRelance(db: Db, ref: string, entry: RelanceEntry): Promise<void> {
  await writeDraftSetting(db, keyOf(ref), JSON.stringify(entry));
}
