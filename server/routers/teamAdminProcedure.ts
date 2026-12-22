import { publicProcedure } from "../_core/trpc";
import { requireAdminSessionFromCookie } from "./adminAuth";

/**
 * Procédure ouverte au compte administrateur de la plateforme ou à une session d'équipe valide (cookie HttpOnly `admin_session`).
 * Sans cela, un conseiller connecté avec son mot de passe était refusé (« Please login ») sur les pré-dossiers agence.
 * L'adresse de la session sert d'auteur dans l'historique et garde les actions réservées au super administrateur.
 */
export const teamAdminProcedure = publicProcedure.use(async ({ ctx, next }) => {
  const { user } = ctx;
  if (user?.role === "admin") return next({ ctx: { ...ctx, user: { email: user.email, role: user.role } } });
  const admin = await requireAdminSessionFromCookie(ctx.req?.headers?.cookie).catch((error: unknown) => {
    // Un visiteur connecté sans session d'équipe garde le refus propre à chaque procédure (« Seuls les administrateurs… »).
    if (user) return null;
    throw error;
  });
  if (!admin) return next({ ctx: { ...ctx, user: { email: user?.email ?? null, role: "user" as const } } });
  return next({ ctx: { ...ctx, user: { email: admin.email, role: "admin" as const } } });
});
