import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { listGridEntries, loadGridOverrides, publicGridOverrides, refreshGridOverrides, resetGridOverride, saveGridOverride } from "../services/countryGridOverrides";
import { requireValidAdminSession } from "./adminAuth";

/** Relecture des listes de pièces par pays : un conseiller corrige la liste et la marque « relue le … ». */
const session = z.string().min(1).max(512);
const target = z.object({ sessionToken: session, sourceKey: z.string().min(1).max(80), kind: z.string().min(1).max(30) });
const line = z.object({ documentType: z.string().trim().min(1).max(120), comment: z.string().trim().min(1).max(400) });

export const adminCountryGridsRouter = router({
  list: publicProcedure.input(z.object({ sessionToken: session })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    const overrides = db ? await refreshGridOverrides(db) : {};
    const entries = listGridEntries(overrides);
    return { entries, reviewed: entries.filter((entry) => entry.review).length, total: entries.length };
  }),

  /** Enregistre la liste (modifiée ou non) et la marque relue. Sans « lines », la liste d'origine est simplement validée. */
  save: publicProcedure
    .input(target.extend({ lines: z.array(line).max(30).optional(), note: z.string().max(300).optional() }))
    .mutation(async ({ input, ctx }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      try {
        await saveGridOverride(db, { sourceKey: input.sourceKey, kind: input.kind, lines: input.lines, note: input.note, reviewedBy: admin.email });
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Enregistrement impossible." });
      }
      const { recordAdminAuditFromContext } = await import("../services/adminAudit");
      await recordAdminAuditFromContext(ctx as any, { adminAccountId: admin.id ?? null, adminEmail: admin.email, action: input.lines ? "country_grid_edited" : "country_grid_reviewed", category: "mutation", resourceType: "country_grid", resourceId: `${input.sourceKey}:${input.kind}`, details: { lines: input.lines?.length ?? null } });
      return { saved: true };
    }),

  reset: publicProcedure.input(target).mutation(async ({ input, ctx }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    await resetGridOverride(db, input.sourceKey, input.kind);
    const { recordAdminAuditFromContext } = await import("../services/adminAudit");
    await recordAdminAuditFromContext(ctx as any, { adminAccountId: admin.id ?? null, adminEmail: admin.email, action: "country_grid_reset", category: "mutation", resourceType: "country_grid", resourceId: `${input.sourceKey}:${input.kind}`, details: {} });
    return { reset: true };
  }),

  /** Public : réglages pour les outils du site (sans nom de conseiller). */
  publicOverrides: publicProcedure.query(async () => {
    const db = await getDb();
    return db ? publicGridOverrides(await loadGridOverrides(db)) : {};
  }),
});
