/**
 * Relances automatiques des candidats inactifs et conversions par pays (administration).
 *
 *  - `settings` / `saveSettings` : interrupteur général, types (pièces, solde, rendez-vous), canaux, plafond hebdomadaire,
 *    calendrier des pièces. Lecture : toute l'équipe ; écriture : direction, super administrateur ou compte sans rôle d'équipe.
 *  - `journal` : relances envoyées, non envoyées (avec la raison) ou en échec, filtrables par adresse, type et statut.
 *  - `conversions` : visites des fiches pays → évaluations lancées → dossiers ouverts, par pays.
 */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { RELANCE_KINDS, RELANCE_LIMITS, summarizeRelanceJournal } from "../../shared/autoRelance";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { recordAdminAudit } from "../services/adminAudit";
import { getAdminTeamRole } from "../services/adminTeamRolesStore";
import { listRelanceJournal, readRelanceSettings, relanceJournalStats, saveRelanceSettings } from "../services/autoRelanceStore";
import { loadCountryConversions } from "../services/countryConversionsLoader";
import { isWhatsAppConfigured } from "../whatsappService";
import { isSuperAdminEmail, requireAdminSessionFromCookie } from "./adminAuth";

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
  return db;
}
type Db = Awaited<ReturnType<typeof dbOrThrow>>;

/** Même règle que l'affectation automatique : direction, super administrateur, ou compte sans rôle d'équipe. */
export async function canManageRelances(db: Db, admin: { id?: number | null; email: string }): Promise<boolean> {
  if (isSuperAdminEmail(admin.email)) return true;
  if (!admin.id) return false;
  const role = await getAdminTeamRole(db, admin.id);
  return role === null || role === "direction";
}

const settingsInput = z.object({
  enabled: z.boolean(),
  kinds: z.object({ documents: z.boolean(), paiement: z.boolean(), rendez_vous: z.boolean(), message: z.boolean().default(false) }),
  channels: z.object({ email: z.boolean(), whatsapp: z.boolean() }),
  maxPerWeek: z.number().int().min(RELANCE_LIMITS.maxPerWeek.min).max(RELANCE_LIMITS.maxPerWeek.max),
  documentScheduleDays: z.array(z.number().int().min(RELANCE_LIMITS.scheduleDay.min).max(RELANCE_LIMITS.scheduleDay.max)).min(1).max(RELANCE_LIMITS.scheduleLength),
  minDaysBetween: z.number().int().min(RELANCE_LIMITS.minDaysBetween.min).max(RELANCE_LIMITS.minDaysBetween.max),
});

export const autoRelanceRouter = router({
  settings: publicProcedure.query(async ({ ctx }) => {
    const admin = await requireAdminSessionFromCookie(ctx.req.headers.cookie);
    const db = await dbOrThrow();
    const [settings, canManage] = await Promise.all([readRelanceSettings(db), canManageRelances(db, admin)]);
    return { settings, canManage, whatsappConfigured: isWhatsAppConfigured() };
  }),

  saveSettings: publicProcedure.input(settingsInput).mutation(async ({ input, ctx }) => {
    const admin = await requireAdminSessionFromCookie(ctx.req.headers.cookie);
    const db = await dbOrThrow();
    if (!(await canManageRelances(db, admin))) throw new TRPCError({ code: "FORBIDDEN", message: "Réglage réservé à la direction : les relances automatiques ne peuvent pas être modifiées avec le rôle Conseiller ou Vérificateur." });
    const saved = await saveRelanceSettings(db, input, admin.email);
    await recordAdminAudit({ adminAccountId: admin.id ?? null, adminEmail: admin.email, action: "auto_relance_settings_changed", category: "mutation", resourceType: "agency_setting", resourceId: "auto_relance_settings", details: { settings: saved } } as any);
    return { success: true, settings: saved };
  }),

  journal: publicProcedure
    .input(z.object({
      days: z.number().int().min(1).max(365).default(30),
      email: z.string().trim().max(320).optional(),
      kind: z.enum(RELANCE_KINDS).optional(),
      status: z.enum(["sent", "skipped", "failed"]).optional(),
    }))
    .query(async ({ input, ctx }) => {
      await requireAdminSessionFromCookie(ctx.req.headers.cookie);
      const db = await dbOrThrow();
      const [entries, stats] = await Promise.all([
        listRelanceJournal(db, { days: input.days, email: input.email || null, kind: input.kind ?? null, status: input.status ?? null, limit: 150 }),
        relanceJournalStats(db, input.days),
      ]);
      return { entries, summary: summarizeRelanceJournal(stats) };
    }),

  conversions: publicProcedure
    .input(z.object({ days: z.number().int().min(1).max(365).default(30) }))
    .query(async ({ input, ctx }) => {
      await requireAdminSessionFromCookie(ctx.req.headers.cookie);
      const db = await dbOrThrow();
      return loadCountryConversions(db, input.days);
    }),
});
