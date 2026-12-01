import { and, eq, like } from "drizzle-orm";
import { agencySettings } from "../../drizzle/schema";
import { PAGE_REVIEW_PREFIX, normalizeReviewPath, reviewKey, type PageReview } from "../../shared/pageReview";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export async function readPageReviews(db: Db): Promise<PageReview[]> {
  const rows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, `${PAGE_REVIEW_PREFIX}%`)).limit(5000);
  const reviews: PageReview[] = [];
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.value ?? "") as { reviewedAt?: string; reviewedBy?: string; note?: string | null };
      if (parsed.reviewedAt) reviews.push({ path: row.key.slice(PAGE_REVIEW_PREFIX.length), reviewedAt: parsed.reviewedAt, reviewedBy: parsed.reviewedBy ?? "", note: parsed.note ?? null });
    } catch { /* ligne illisible : ignorée */ }
  }
  return reviews;
}

/** Marque une page relue (date + administrateur). Remplace une relecture précédente. */
export async function markPageReviewed(db: Db, path: string, actor: string, note: string | null, now = new Date()): Promise<PageReview> {
  const key = reviewKey(path);
  const value = JSON.stringify({ reviewedAt: now.toISOString(), reviewedBy: actor, note: note?.trim() ? note.trim().slice(0, 300) : null });
  const [existing] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
  if (existing) await db.update(agencySettings).set({ settingValue: value }).where(and(eq(agencySettings.settingKey, key)));
  else await db.insert(agencySettings).values({ settingKey: key, settingValue: value });
  return { path: normalizeReviewPath(path), reviewedAt: now.toISOString(), reviewedBy: actor, note: note?.trim() || null };
}

/** Retire la marque de relecture : la date publique disparaît aussitôt. */
export async function unmarkPageReviewed(db: Db, path: string): Promise<void> {
  await db.delete(agencySettings).where(eq(agencySettings.settingKey, reviewKey(path)));
}
