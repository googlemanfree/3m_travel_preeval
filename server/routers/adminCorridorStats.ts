/**
 * Statistiques par pays et par corridor (administration) : charge les lignes réelles et délègue le calcul à shared/corridorStats.ts.
 * Lecture seule : aucune écriture, aucune donnée nominative renvoyée (uniquement des compteurs et des délais).
 * Mêmes sources que le tableau de bord de suivi (server/routers/adminTracking.ts) : dossiers en ligne, dossiers agence, journal des statuts ;
 * plus les candidatures études (pays de l'établissement) pour le corridor admission.
 */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { buildCorridorStats } from "../../shared/corridorStats";
import { countryNameFr } from "../../shared/publicJobOffers";
import { logger } from "../_core/logger";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { loadCorridorInputs } from "../services/corridorStatsLoader";
import { requireValidAdminSession } from "./adminAuth";

export const adminCorridorStatsRouter = router({
  adminCorridorStats: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      days: z.number().int().min(7).max(365).default(90),
      staleDays: z.number().int().min(2).max(120).default(7),
    }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const now = new Date();
      try {
        const { dossiers, transitions, admissions } = await loadCorridorInputs(db, now);
        return buildCorridorStats({
          now, periodDays: input.days, staleDays: input.staleDays, dossiers, transitions,
          admissionApplications: admissions.applications, admissionEvents: admissions.events, countryLabel: countryNameFr,
        });
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        logger.error("admin_corridor_stats.failed", {}, error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Statistiques indisponibles pour le moment. Réessayez dans quelques instants." });
      }
    }),
});
