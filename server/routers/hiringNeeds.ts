import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { createSubmissionGuard } from "../_core/publicRateLimit";
import { getDb } from "../db";
import { HIRING_SOURCES, HIRING_STAGES, countBySource, sortHiringNeeds } from "../../shared/hiringNeeds";
import { requireValidAdminSession } from "./adminAuth";
import { createHiringNeed, listHiringNeeds, updateHiringNeed } from "../services/hiringNeeds";

const submitGuard = createSubmissionGuard({
  perClient: { limit: 5, windowMs: 60 * 60_000 },
  perEmail: { limit: 3, windowMs: 24 * 60 * 60_000 },
  global: { limit: 200, windowMs: 60 * 60_000 },
});

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).optional().transform((value) => (value ? value : null));
const optionalDay = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullish().transform((value) => value ?? null);

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
  return db;
}

/** Besoins de recrutement : dépôt public (aucun accès aux profils) et suivi commercial par l'administration. */
export const hiringNeedsRouter = router({
  submit: publicProcedure
    .input(z.object({
      company: text(160).min(2),
      country: text(100).min(2),
      role: text(160).min(2),
      positions: z.number().int().min(1).max(500),
      startDate: optionalDay,
      contactName: text(120).min(2),
      contactEmail: text(190).email(),
      contactPhone: optionalText(40),
      message: optionalText(1500),
      acceptContact: z.literal(true),
      /** Champ piège : un humain ne le remplit pas. */
      website: text(200).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (input.website) return { success: true as const, reference: "OK" }; // robot : réponse neutre, rien n'est enregistré
      submitGuard.assertAllowed(ctx.req, input.contactEmail);
      const db = await requireDb();
      const { acceptContact: _accept, website: _website, ...need } = input;
      const created = await createHiringNeed(db, { ...need, startDate: need.startDate ?? null, contactPhone: need.contactPhone ?? null, message: need.message ?? null });
      return { success: true as const, reference: created.code };
    }),

  adminList: publicProcedure.input(z.object({ sessionToken: z.string().min(1).max(512) })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const needs = sortHiringNeeds(await listHiringNeeds(db));
    return { needs, bySource: countBySource(needs) };
  }),

  adminUpdate: publicProcedure.input(z.object({
    sessionToken: z.string().min(1).max(512),
    code: z.string().regex(/^[0-9A-F]{10}$/),
    stage: z.enum(HIRING_STAGES).optional(),
    source: z.enum(HIRING_SOURCES).optional(),
    lastContactAt: optionalDay,
    nextFollowUpAt: optionalDay,
    notes: text(1500).nullish().transform((value) => value || null),
  })).mutation(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const { sessionToken: _s, code, ...patch } = input;
    const updated = await updateHiringNeed(db, code, patch);
    if (!updated) throw new TRPCError({ code: "NOT_FOUND", message: "Demande introuvable." });
    return updated;
  }),
});
