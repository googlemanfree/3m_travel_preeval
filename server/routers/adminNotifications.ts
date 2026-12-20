/**
 * Routeur tRPC — Notifications internes du tableau de bord admin
 *
 * Système par sondage (polling) : le client interroge régulièrement cette
 * route pour savoir s'il y a du nouveau (nouveaux dossiers, nouveaux
 * messages de contact...). Simple et fiable, sans infrastructure
 * supplémentaire (pas de WebSocket à maintenir).
 */

import { publicProcedure, router } from "../_core/trpc";
import { z } from "zod";
import { getDb } from "../db";
import { adminNotifications } from "../../drizzle/schema";
import { eq, desc, or, isNull, and, gte, sql } from "drizzle-orm";
import { isSuperAdminEmail, requireValidAdminSession } from "./adminAuth";
import { logger } from "../_core/logger";
import { withAdminNotificationLinks } from "../services/adminNotificationLinks";

/**
 * Créer une notification admin. Utilisé en interne par les autres routeurs
 * (évaluation, contact...) quand un événement notable survient.
 */
export async function notifyAdmins(input: {
  type: "new_evaluation" | "new_contact_message" | "new_document" | "payment_received" | "simulator_load_failed";
  title: string;
  message: string;
  relatedId?: string;
  targetAdminType?: "evaluation" | "accompagnement" | "procedures";
}) {
  try {
    const db = await getDb();
    if (!db) return;
    await db.insert(adminNotifications).values({
      type: input.type,
      title: input.title,
      message: input.message,
      relatedId: input.relatedId,
      targetAdminType: input.targetAdminType,
      isRead: false,
    });
  } catch (err) {
    // Ne jamais faire échouer l'action principale (ex: soumission d'évaluation)
    // à cause d'un souci de notification.
    logger.error("admin_notifications.create_failed", { type: input.type }, err);
  }
}

/**
 * Notifications visibles par un compte : celles de son type d'équipe et celles sans cible.
 * Le super administrateur voit toutes les cloches (messages et pièces des clients visent l'équipe accompagnement,
 * qu'il pilote quel que soit le type de son propre compte).
 */
export function visibleTo(admin: { email?: string | null; adminType: "evaluation" | "accompagnement" | "procedures" }) {
  if (isSuperAdminEmail(admin.email)) return sql`1 = 1`;
  return or(isNull(adminNotifications.targetAdminType), eq(adminNotifications.targetAdminType, admin.adminType));
}

export const adminNotificationsRouter = router({
  simulatorHealth: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      const simulators = [
        { key: "express", label: "Simulateur express", route: "/" },
        { key: "canada_score", label: "Simulateur Canada", route: "/canada" },
        { key: "study_evaluation", label: "Questionnaire Études", route: "/etudes" },
      ] as const;
      if (!db) {
        return {
          updatedAt: new Date(),
          incidents: [],
          simulators: simulators.map((simulator) => ({ ...simulator, status: "unknown" as const, incidents24h: 0, lastIncidentAt: null })),
        };
      }

      const rows = await db
        .select()
        .from(adminNotifications)
        .where(and(
          eq(adminNotifications.type, "simulator_load_failed"),
          or(isNull(adminNotifications.targetAdminType), eq(adminNotifications.targetAdminType, admin.adminType)),
        ))
        .orderBy(desc(adminNotifications.createdAt))
        .limit(100);
      const since = Date.now() - 24 * 60 * 60 * 1000;
      const incidents = rows.map((row) => ({ id: row.id, message: row.message, createdAt: row.createdAt, isRead: row.isRead }));
      const health = simulators.map((simulator) => {
        const matching = rows.filter((row) => row.message.includes(`simulateur ${simulator.key}`));
        const incidents24h = matching.filter((row) => row.createdAt.getTime() >= since).length;
        return {
          ...simulator,
          status: incidents24h === 0 ? (matching.length === 0 ? "normal" : "recovered") : (incidents24h >= 3 ? "attention" : "degraded"),
          incidents24h,
          lastIncidentAt: matching[0]?.createdAt ?? null,
        };
      });
      return { updatedAt: new Date(), incidents, simulators: health };
    }),

  /**
   * Liste des notifications pour l'admin connecté (les siennes + celles
   * sans type ciblé), les plus récentes en premier.
   */
  list: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), limit: z.number().min(1).max(100).default(30), unreadOnly: z.boolean().optional() }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) return { notifications: [], unreadCount: 0 };

      const visible = visibleTo(admin);
      const [rawRows, [unread]] = await Promise.all([
        db.select().from(adminNotifications).where(input.unreadOnly ? and(visible, eq(adminNotifications.isRead, false)) : visible).orderBy(desc(adminNotifications.createdAt)).limit(input.limit),
        // Compté en base : avant, seules les `limit` dernières étaient comptées (le badge plafonnait et cachait les non-lues plus anciennes).
        db.select({ total: sql<number>`count(*)` }).from(adminNotifications).where(and(visible, eq(adminNotifications.isRead, false))),
      ]);

      // Chaque alerte porte sa destination (fiche 360° ou section) : un clic dans la cloche mène au bon endroit.
      const rows = await withAdminNotificationLinks(db, rawRows);
      return { notifications: rows, unreadCount: Number(unread?.total ?? rows.filter((n) => !n.isRead).length) };
    }),

  /**
   * Marquer une notification comme lue.
   */
  markAsRead: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), notificationId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) return { success: false };

      await db
        .update(adminNotifications)
        .set({ isRead: true })
        .where(eq(adminNotifications.id, input.notificationId));

      return { success: true };
    }),

  /**
   * Marquer toutes les notifications visibles par cet admin comme lues.
   */
  markAllAsRead: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) return { success: false };

      await db
        .update(adminNotifications)
        .set({ isRead: true })
        .where(visibleTo(admin));

      return { success: true };
    }),
});
