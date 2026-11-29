import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { renderWeeklyReportText } from "../../shared/weeklyReport";
import { buildWeeklyReport, readWeeklyReportSettings, saveWeeklyReportSettings, sendWeeklyReport } from "../services/weeklyReport";
import { requireValidAdminSession } from "./adminAuth";

/** Rapport hebdomadaire de l'équipe : aperçu, destinataires, envoi d'essai à soi-même. */
const session = z.string().min(1).max(512);
const testSends = new Map<number, number[]>();

export const adminWeeklyReportRouter = router({
  get: publicProcedure.input(z.object({ sessionToken: session })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    const [settings, report] = await Promise.all([readWeeklyReportSettings(db), buildWeeklyReport(db)]);
    return { settings, report, preview: renderWeeklyReportText(report) };
  }),

  saveSettings: publicProcedure
    .input(z.object({ sessionToken: session, enabled: z.boolean(), emails: z.array(z.string().trim().toLowerCase().email().max(320)).max(10) }))
    .mutation(async ({ input, ctx }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const settings = await saveWeeklyReportSettings(db, { enabled: input.enabled, emails: input.emails });
      const { recordAdminAuditFromContext } = await import("../services/adminAudit");
      await recordAdminAuditFromContext(ctx as any, { adminAccountId: admin.id ?? null, adminEmail: admin.email, action: "weekly_report_settings", category: "mutation", resourceType: "weekly_report", resourceId: "settings", details: { enabled: settings.enabled, recipients: settings.emails.length } });
      return settings;
    }),

  /** Envoie le rapport actuel à l'administrateur connecté uniquement (3 par heure). */
  sendTest: publicProcedure.input(z.object({ sessionToken: session })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const key = admin.id ?? 0;
    const now = Date.now();
    const recent = (testSends.get(key) ?? []).filter((at) => now - at < 3_600_000);
    if (recent.length >= 3) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "3 envois d'essai par heure au maximum." });
    testSends.set(key, [...recent, now]);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    const result = await sendWeeklyReport(db, [admin.email]);
    // SERVICE_UNAVAILABLE : un message INTERNAL_SERVER_ERROR serait masqué par le formateur d'erreurs (le conseiller ne verrait pas la cause).
    if (result.sent === 0) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "L'e-mail n'a pas pu être envoyé : voir l'onglet « Santé des e-mails »." });
    return { sentTo: admin.email };
  }),
});
