import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { logger } from "./logger";
import { findAdminByEmail, findAdminBySessionToken, recordAdminAuditFromContext } from "../services/adminAudit";
import { getAdminTeamRole, shouldLogAccess } from "../services/adminTeamRolesStore";
import { ACCESS_LOG_WINDOW_MS, ACCESS_LOGGED_READS, PROCEDURE_PERMISSIONS, permissionDeniedMessage, roleHasPermission } from "../../shared/adminTeamRoles";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter(opts) {
    const { shape, error, path } = opts;

    // Toujours journaliser l'erreur côté serveur pour le débogage et le suivi.
    if (error.code === "INTERNAL_SERVER_ERROR") {
      logger.error("trpc.internal_error", { path }, error.cause ?? error);
    } else {
      logger.warn("trpc.request_error", { path, code: error.code, message: error.message });
    }

    // Ne jamais renvoyer le message brut d'une erreur interne (qui peut
    // contenir une requête SQL, ses paramètres, ou une trace technique) au
    // client. Les autres codes (BAD_REQUEST, CONFLICT, NOT_FOUND,
    // UNAUTHORIZED, FORBIDDEN...) proviennent de messages que nous rédigeons
    // nous-mêmes volontairement pour l'utilisateur, donc ils passent tels quels.
    if (error.code === "INTERNAL_SERVER_ERROR") {
      return {
        ...shape,
        message: "Une erreur interne est survenue. Veuillez réessayer.",
      };
    }

    return shape;
  },
});

export const router = t.router;

const ADMIN_ROUTE_RE = /(^|\.)(admin|adminAuth|adminPasswordReset|adminCandidateManagement|adminSavedViews|adminDossier|adminDashboardStats|adminNotifications|adminAudit|adminActivation|evaluationAdmin|evisaAdmin|schedulerAdmin)(\.|$)/i;

/**
 * Audit transversal des routes admin. Les détails d’entrée ne sont jamais persistés :
 * seuls le chemin, le type d’opération et les identifiants de ressource explicitement
 * sûrs peuvent être enregistrés par les procédures spécialisées.
 */
const adminAuditMiddleware = t.middleware(async opts => {
  const { path, type, input, ctx, next } = opts;
  if (!ADMIN_ROUTE_RE.test(path)) return next();

  const isAuthPath = path.startsWith("adminAuth.login") || path.startsWith("adminAuth.logout") || path.startsWith("adminAuth.changePassword");
  // Seules les modifications et l'authentification sont journalisées : une simple lecture n'a pas besoin de retrouver le compte ici
  // (chaque procédure valide déjà sa session). Avant, chaque lecture payait un aller-retour inutile vers la base avant de commencer.
  if (!isAuthPath && type !== "mutation") return next();

  const payload = (input && typeof input === "object") ? input as Record<string, unknown> : {};
  const sessionToken = typeof payload.sessionToken === "string" ? payload.sessionToken : null;
  const email = typeof payload.email === "string" ? payload.email : null;
  const admin = sessionToken ? await findAdminBySessionToken(sessionToken) : (email ? await findAdminByEmail(email) : null);

  const result = await next();

  const ok = result.ok;
  await recordAdminAuditFromContext(ctx, {
    adminAccountId: admin?.id ?? null,
    adminEmail: admin?.email ?? (email ?? "unknown-admin"),
    action: `${type}:${path}`,
    category: isAuthPath ? "auth" : "mutation",
    outcome: ok ? "success" : "failure",
    details: { procedure: path, operationType: type },
  });
  return result;
});

/** Jeton de session admin d'une requête : champ `sessionToken` de l'entrée, sinon cookie HttpOnly `admin_session`. */
function adminSessionTokenOf(input: unknown, cookieHeader: string | undefined): string | null {
  const payload = (input && typeof input === "object") ? input as Record<string, unknown> : {};
  if (typeof payload.sessionToken === "string" && payload.sessionToken) return payload.sessionToken;
  const raw = (cookieHeader ?? "").split(";").map(part => part.trim()).find(part => part.startsWith("admin_session="))?.slice("admin_session=".length);
  return raw ? decodeURIComponent(raw) : null;
}

/**
 * Rôles d'équipe (shared/adminTeamRoles.ts) : refuse les procédures protégées aux rôles qui n'ont pas la permission,
 * et inscrit au journal des accès les lectures sensibles (fiche candidat, identité passeport). Un compte sans rôle
 * d'équipe et le super administrateur gardent tous leurs accès. Une session invalide est laissée à la procédure.
 */
const adminTeamAccessMiddleware = t.middleware(async opts => {
  const { path, input, ctx, next } = opts;
  const permission = PROCEDURE_PERMISSIONS[path];
  const logged = ACCESS_LOGGED_READS[path];
  if (!permission && !logged) return next();
  const token = adminSessionTokenOf(input, ctx.req?.headers?.cookie);
  if (!token) return next();
  const { requireValidAdminSession, isSuperAdminEmail } = await import("../routers/adminAuth");
  const admin = await requireValidAdminSession(token).catch(() => null);
  if (!admin) return next();
  if (permission && !isSuperAdminEmail(admin.email)) {
    const { getDb } = await import("../db");
    const db = await getDb();
    const role = db ? await getAdminTeamRole(db, admin.id).catch(() => null) : null;
    if (role && !roleHasPermission(role, permission)) {
      await recordAdminAuditFromContext(ctx, { adminAccountId: admin.id, adminEmail: admin.email, action: "permission_denied", category: "security", outcome: "failure", details: { procedure: path, permission, teamRole: role } });
      throw new TRPCError({ code: "FORBIDDEN", message: permissionDeniedMessage(permission, role) });
    }
  }
  const result = await next();
  if (logged && result.ok) {
    const payload = (input && typeof input === "object") ? input as Record<string, unknown> : {};
    const resourceId = payload[logged.idField] == null ? null : String(payload[logged.idField]).slice(0, 80);
    if (resourceId && shouldLogAccess(`${admin.id}:${logged.action}:${resourceId}`, ACCESS_LOG_WINDOW_MS)) {
      await recordAdminAuditFromContext(ctx, { adminAccountId: admin.id, adminEmail: admin.email, action: logged.action, category: "access", resourceType: logged.resourceType, resourceId, details: { procedure: path } });
    }
  }
  return result;
});

export const publicProcedure = t.procedure.use(adminAuditMiddleware).use(adminTeamAccessMiddleware);

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'admin') {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);
