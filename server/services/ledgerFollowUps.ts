import { inArray, like } from "drizzle-orm";
import { agencyDossiers, agencySettings, applications } from "../../drizzle/schema";
import type { Ledger } from "../../shared/paymentLedger";
import type { LedgerFollowUpRow } from "../../shared/ledgerFollowUps";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Tous les versements enregistrés (hors annulés), avec le nom du dossier. Lecture seule. */
export async function loadLedgerEntries(db: Db): Promise<LedgerFollowUpRow[]> {
  const rows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, "payment_ledger:%")).limit(5000);
  const parsed: Array<{ source: "online" | "agency"; id: number; ledger: Ledger }> = [];
  for (const row of rows) {
    const [, source, rawId] = row.key.split(":");
    const id = Number(rawId);
    if ((source !== "online" && source !== "agency") || !Number.isInteger(id)) continue;
    try {
      const ledger = JSON.parse(row.value ?? "") as Ledger;
      if (Array.isArray(ledger.entries) && ledger.entries.some((entry) => !entry.voidedAt)) parsed.push({ source, id, ledger });
    } catch { /* ligne illisible : ignorée */ }
  }
  if (parsed.length === 0) return [];
  const names = new Map<string, string>();
  const agencyIds = parsed.filter((item) => item.source === "agency").map((item) => item.id);
  const onlineIds = parsed.filter((item) => item.source === "online").map((item) => item.id);
  if (agencyIds.length) for (const row of await db.select({ id: agencyDossiers.id, fullName: agencyDossiers.fullName }).from(agencyDossiers).where(inArray(agencyDossiers.id, agencyIds))) names.set(`agency:${row.id}`, row.fullName);
  if (onlineIds.length) for (const row of await db.select({ id: applications.id, fullName: applications.fullName }).from(applications).where(inArray(applications.id, onlineIds))) names.set(`online:${row.id}`, row.fullName);
  const result: LedgerFollowUpRow[] = [];
  for (const item of parsed) {
    const fullName = names.get(`${item.source}:${item.id}`);
    if (!fullName) continue; // dossier supprimé : plus de suivi
    for (const entry of item.ledger.entries) if (!entry.voidedAt) result.push({ ref: `${item.source}_${item.id}`, fullName, entry });
  }
  return result;
}
