import { randomBytes } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { agencySettings } from "../../drizzle/schema";
import { HIRING_NEED_PREFIX, type HiringNeed, type HiringSource, type HiringStage } from "../../shared/hiringNeeds";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type NewHiringNeed = Pick<HiringNeed, "company" | "country" | "role" | "positions" | "startDate" | "contactName" | "contactEmail" | "contactPhone" | "message">;

export async function createHiringNeed(db: Db, input: NewHiringNeed, now = new Date()): Promise<HiringNeed> {
  const need: HiringNeed = {
    ...input,
    code: randomBytes(5).toString("hex").toUpperCase(),
    createdAt: now.toISOString(),
    stage: "need_received",
    source: "site",
    lastContactAt: null,
    nextFollowUpAt: null,
    notes: null,
  };
  await db.insert(agencySettings).values({ settingKey: `${HIRING_NEED_PREFIX}${need.code}`, settingValue: JSON.stringify(need) });
  return need;
}

export async function listHiringNeeds(db: Db): Promise<HiringNeed[]> {
  const rows = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, `${HIRING_NEED_PREFIX}%`)).limit(2000);
  const needs: HiringNeed[] = [];
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.value ?? "") as HiringNeed;
      if (parsed?.code) needs.push(parsed);
    } catch { /* ligne illisible : ignorée */ }
  }
  return needs;
}

export type HiringNeedPatch = Partial<{ stage: HiringStage; source: HiringSource; lastContactAt: string | null; nextFollowUpAt: string | null; notes: string | null }>;

export async function updateHiringNeed(db: Db, code: string, patch: HiringNeedPatch): Promise<HiringNeed | null> {
  const key = `${HIRING_NEED_PREFIX}${code}`;
  const [row] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
  if (!row) return null;
  const current = JSON.parse(row.value ?? "{}") as HiringNeed;
  const next: HiringNeed = { ...current, ...patch };
  await db.update(agencySettings).set({ settingValue: JSON.stringify(next) }).where(eq(agencySettings.settingKey, key));
  return next;
}
