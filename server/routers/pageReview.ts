import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { buildReviewRows, normalizeReviewPath } from "../../shared/pageReview";
import { getIndexablePublicPaths } from "../publicPrerender";
import { requireValidAdminSession } from "./adminAuth";
import { markPageReviewed, readPageReviews, unmarkPageReviewed } from "../services/pageReviews";

let publicCache: { at: number; dates: Record<string, string> } | null = null;

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
  return db;
}

/** Registre de relecture des pages : seules les pages marquées relues par un administrateur affichent une date publique. */
export const pageReviewRouter = router({
  /** Public : chemin → date de relecture, pour les seules pages relues. Aucune donnée personnelle. */
  publicDates: publicProcedure.query(async () => {
    if (publicCache && Date.now() - publicCache.at < 60_000) return { dates: publicCache.dates };
    try {
      const db = await requireDb();
      const dates: Record<string, string> = {};
      for (const review of await readPageReviews(db)) dates[normalizeReviewPath(review.path)] = review.reviewedAt;
      publicCache = { at: Date.now(), dates };
      return { dates };
    } catch { return { dates: {} as Record<string, string> }; }
  }),

  list: publicProcedure.input(z.object({ sessionToken: z.string().min(1).max(512) })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    return buildReviewRows(getIndexablePublicPaths(), await readPageReviews(db));
  }),

  mark: publicProcedure.input(z.object({ sessionToken: z.string().min(1).max(512), path: z.string().min(1).max(200), note: z.string().max(300).optional() })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    publicCache = null;
    return markPageReviewed(db, input.path, (admin as { email?: string }).email || "administrateur", input.note ?? null);
  }),

  unmark: publicProcedure.input(z.object({ sessionToken: z.string().min(1).max(512), path: z.string().min(1).max(200) })).mutation(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    publicCache = null;
    await unmarkPageReviewed(db, input.path);
    return { success: true };
  }),
});
