import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, like, or } from "drizzle-orm";
import { z } from "zod";
import { adminAccounts, adminAuditLogs } from "../../drizzle/schema";
import { getDb } from "../db";
import { publicProcedure, router } from "../_core/trpc";
import { isSuperAdminEmail, requireSuperAdminSession, requireValidAdminSession } from "./adminAuth";
import { recordAdminAuditFromContext } from "../services/adminAudit";
import { getAdminTeamRole, listAdminTeamRoles, setAdminTeamRole } from "../services/adminTeamRolesStore";
import { ADMIN_PERMISSIONS, ADMIN_TEAM_ROLES, roleHasPermission, type AdminTeamRole } from "../../shared/adminTeamRoles";

const token = z.object({ sessionToken: z.string().min(1).max(512) });

/** Actions montrées dans le journal des accès : lectures sensibles, exports, refus de rôle, changements de rôle. */
const ACCESS_JOURNAL_ACTIONS = ["candidate_file_opened", "passport_identity_viewed", "dossier_export", "permission_denied", "team_role_changed", "tracking_link_issued", "tracking_link_revoked"] as const;

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  return db;
}

export const adminTeamRolesRouter = router({
  /** Rôle et permissions du compte connecté (le super administrateur est toujours « direction »). */
  me: publicProcedure.input(token).query(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await dbOrThrow();
    const superAdmin = isSuperAdminEmail(admin.email);
    const role: AdminTeamRole | null = superAdmin ? "direction" : await getAdminTeamRole(db, admin.id);
    return {
      role,
      superAdmin,
      canAssignRoles: superAdmin,
      permissions: Object.fromEntries(ADMIN_PERMISSIONS.map((permission) => [permission, superAdmin || roleHasPermission(role, permission)])) as Record<(typeof ADMIN_PERMISSIONS)[number], boolean>,
    };
  }),

  /** Équipe et rôles : réservé au super administrateur, qui seul attribue les rôles. */
  list: publicProcedure.input(token).query(async ({ input }) => {
    await requireSuperAdminSession(input.sessionToken);
    const db = await dbOrThrow();
    const [accounts, roles] = await Promise.all([
      db.select({ id: adminAccounts.id, email: adminAccounts.email, fullName: adminAccounts.fullName, adminType: adminAccounts.adminType, status: adminAccounts.status, lastLoginAt: adminAccounts.lastLoginAt }).from(adminAccounts).orderBy(adminAccounts.fullName),
      listAdminTeamRoles(db),
    ]);
    return accounts.map((account) => {
      const superAdmin = isSuperAdminEmail(account.email);
      const assigned = roles.get(account.id);
      return { ...account, superAdmin, teamRole: superAdmin ? ("direction" as const) : assigned?.role ?? null, assignedBy: assigned?.assignedBy ?? null, roleUpdatedAt: assigned?.updatedAt ?? null };
    });
  }),

  setRole: publicProcedure.input(token.extend({ adminAccountId: z.number().int().positive(), teamRole: z.enum(ADMIN_TEAM_ROLES).nullable() })).mutation(async ({ input, ctx }) => {
    const actor = await requireSuperAdminSession(input.sessionToken);
    const db = await dbOrThrow();
    const [target] = await db.select({ id: adminAccounts.id, email: adminAccounts.email }).from(adminAccounts).where(eq(adminAccounts.id, input.adminAccountId)).limit(1);
    if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "Compte administrateur introuvable." });
    if (isSuperAdminEmail(target.email)) throw new TRPCError({ code: "BAD_REQUEST", message: "Le compte de direction garde toujours le rôle Direction." });
    const previous = await getAdminTeamRole(db, target.id, 0);
    await setAdminTeamRole(db, target.id, input.teamRole, actor.email);
    await recordAdminAuditFromContext(ctx, { adminAccountId: actor.id, adminEmail: actor.email, action: "team_role_changed", category: "security", resourceType: "admin_account", resourceId: String(target.id), details: { target: target.email, from: previous ?? "non_attribue", to: input.teamRole ?? "non_attribue" } });
    return { success: true, teamRole: input.teamRole };
  }),

  /** Journal des accès (permission « audit.read », vérifiée aussi par le middleware des rôles). */
  accessLog: publicProcedure.input(token.extend({
    adminEmail: z.string().trim().toLowerCase().max(320).default(""),
    resource: z.string().trim().max(120).default(""),
    limit: z.number().int().min(10).max(200).default(100),
  })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    const db = await dbOrThrow();
    const filters = [
      inArray(adminAuditLogs.action, [...ACCESS_JOURNAL_ACTIONS]),
      input.adminEmail ? eq(adminAuditLogs.adminEmail, input.adminEmail) : undefined,
      input.resource ? or(like(adminAuditLogs.resourceId, `%${input.resource.replace(/[\\%_]/g, (match) => `\\${match}`)}%`)) : undefined,
    ].filter(Boolean) as NonNullable<Parameters<typeof and>[0]>[];
    const rows = await db.select({ id: adminAuditLogs.id, adminEmail: adminAuditLogs.adminEmail, action: adminAuditLogs.action, resourceType: adminAuditLogs.resourceType, resourceId: adminAuditLogs.resourceId, outcome: adminAuditLogs.outcome, ipAddress: adminAuditLogs.ipAddress, createdAt: adminAuditLogs.createdAt })
      .from(adminAuditLogs).where(and(...filters)).orderBy(desc(adminAuditLogs.createdAt)).limit(input.limit);
    return { rows };
  }),
});
