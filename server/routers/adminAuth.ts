/**
 * Routeur tRPC — Authentification Admin (Email + Mot de passe)
 * Système d'authentification séparé pour les administrateurs (Évaluation,
 * Accompagnement, Procédures), indépendant du compte plateforme et du
 * compte candidat.
 */

import { findKeptSession, keepPreviousPrimary, revokeAllKeptSessions, revokeKeptSession } from "../services/adminSessions";
import { publicProcedure, router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { getDb } from "../db";
import { adminAccounts, adminSessionEvents, evaluations, flightBookingRequests, insuranceRequests } from "../../drizzle/schema";
import { and, count, desc, eq, gte, inArray, notInArray } from "drizzle-orm";
import { sendEmail } from "../_core/email";
import { getPasswordChangedEmailTemplate, getPasswordChangeFailedEmailTemplate } from "../_core/emailTemplates";
import { randomBytes, randomInt } from "node:crypto";
import { checkLoginAttempts, getLoginAttemptStatus, recordExemptLoginAttempt, recordFailedAttempt, recordSlowdownFailure, resetExemptLoginAttempts, resetLoginAttempts, resetSlowdown, runExclusiveLogin, scopedLoginIdentifier, slowdownDelayMs } from "../loginAttemptsService";
function esc(v: string | undefined | null): string { return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
import { beginTwoFactorEnrollment, confirmTwoFactorEnrollment, getTwoFactorStatus, verifyTwoFactor } from "../twoFactor";

export const ADMIN_SESSION_COOKIE = "admin_session";
export const SUPER_ADMIN_EMAIL = "aureoldonfack@gmail.com";
const ADMIN_SESSION_DURATION_MS = 24 * 60 * 60 * 1000;

// Générer un token de session
function generateSessionToken(): string {
  return randomBytes(48).toString("base64url");
}

/**
 * Valide un sessionToken admin et retourne le compte admin correspondant.
 * Lève une TRPCError UNAUTHORIZED si la session est invalide/expirée.
 */
type AdminSessionOptions = { allowPasswordChange?: boolean };

export async function requireValidAdminSession(sessionToken: string, options: AdminSessionOptions = {}) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

  const rows = await db
    .select()
    .from(adminAccounts)
    .where(eq(adminAccounts.sessionToken, sessionToken))
    .limit(1);

  let admin = rows[0];
  let expiresAt: Date | null = admin?.sessionExpiresAt ?? null;
  if (!admin) {
    // Jeton remplacé par une connexion plus récente (autre fenêtre, autre appareil) : il reste valable jusqu'à sa propre échéance.
    const kept = await findKeptSession(db, sessionToken);
    const [owner] = kept ? await db.select().from(adminAccounts).where(eq(adminAccounts.id, kept.adminId)).limit(1) : [];
    if (!kept || !owner) throw new TRPCError({ code: "UNAUTHORIZED", message: "Session invalide" });
    admin = owner;
    expiresAt = kept.expiresAt;
  }
  if (admin.status !== "active") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Compte administrateur désactivé" });
  }
  if (!expiresAt || new Date() > expiresAt) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Session expirée" });
  }

  if (admin.requiresPasswordChange && !options.allowPasswordChange) {
    throw new TRPCError({ code: "FORBIDDEN", message: "PASSWORD_CHANGE_REQUIRED" });
  }

  return admin;
}

/**
 * Garde les opérations sensibles (réinitialisation globale et corbeille) au
 * compte de direction identifié par son adresse, en plus de la session admin.
 */
export async function requireSuperAdminSession(sessionToken: string) {
  const admin = await requireValidAdminSession(sessionToken);
  if (admin.email.trim().toLowerCase() !== SUPER_ADMIN_EMAIL) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Cette action est réservée au super administrateur." });
  }
  return admin;
}

export function isSuperAdminEmail(email: string | null | undefined) {
  return email?.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

/**
 * Verrouillage automatique de la connexion administrateur (« Trop de tentatives… ») : désactivé à la demande de la direction.
 * Les échecs restent journalisés (tableau de sécurité) et une alerte e-mail part après trois échecs ; le 2FA reste exigé selon la configuration.
 * Remettre à true pour rétablir le verrouillage de 15 minutes après 3 échecs.
 */
export const ADMIN_LOGIN_LOCKOUT_ENABLED = false;
const isLockoutExempt = (email: string | null | undefined) => !ADMIN_LOGIN_LOCKOUT_ENABLED || isSuperAdminEmail(email);

async function notifyExemptLoginAttempts(email: string, reason: string) {
  const identifier = scopedLoginIdentifier("admin", email);
  if (!recordExemptLoginAttempt(identifier)) return;

  try {
    const timestamp = new Date().toLocaleString("fr-FR", { timeZone: "Africa/Douala" });
    await sendEmail({
      to: SUPER_ADMIN_EMAIL,
      subject: "Alerte sécurité — tentatives répétées sur votre compte administrateur",
      html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#172033">
        <h2 style="color:#1e40af">Alerte sécurité 3M TRAVEL AGENCY</h2>
        <p>Trois tentatives de connexion non abouties ont été détectées sur le compte administrateur <strong>${esc(email)}</strong>.</p>
        <p><strong>Motif :</strong> ${esc(reason)}</p>
        <p><strong>Date :</strong> ${esc(timestamp)} (Africa/Douala)</p>
        <p>Aucun mot de passe ni code MFA n’est inclus dans cette alerte. Si ces tentatives ne sont pas les vôtres, vérifiez vos accès et votre appareil.</p>
        <p style="color:#667085;font-size:12px">Notification automatique — hello@3mtravelagency.com</p>
      </div>`,
    });
  } catch (error) {
    console.error("[Admin Auth] Security alert email failed:", error);
  }
}

/** Récupère et valide exclusivement le jeton contenu dans le cookie HttpOnly admin. */
export async function requireAdminSessionFromCookie(cookieHeader: string | undefined, options: AdminSessionOptions = {}) {
  const sessionCookie = (cookieHeader ?? "")
    .split(";")
    .map(part => part.trim())
    .find(part => part.startsWith(`${ADMIN_SESSION_COOKIE}=`))
    ?.slice(`${ADMIN_SESSION_COOKIE}=`.length);
  if (!sessionCookie) throw new TRPCError({ code: "UNAUTHORIZED", message: "Session administrateur requise." });
  return requireValidAdminSession(decodeURIComponent(sessionCookie), options);
}

export const adminAuthRouter = router({
  /**
   * Établit une session admin 24 h après authentification OAuth, uniquement si
   * l’adresse OAuth appartient déjà à un compte administrateur actif.
   */
  bootstrapPlatformSession: publicProcedure.query(async ({ ctx }) => {
    const platformEmail = ctx.user?.email?.trim().toLowerCase();
    if (!platformEmail) return { authenticated: false } as const;

    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
    const rows = await db.select().from(adminAccounts).where(eq(adminAccounts.email, platformEmail)).limit(1);
    const admin = rows[0];
    if (!admin || admin.status !== "active") return { authenticated: false } as const;

    const twoFactor = await getTwoFactorStatus("admin", admin.id);
    if (twoFactor.enabled) return { authenticated: false, requiresTwoFactor: true } as const;

    const sessionToken = generateSessionToken();
    const sessionExpiresAt = new Date(Date.now() + ADMIN_SESSION_DURATION_MS);
    await keepPreviousPrimary(db, admin);
    await db.update(adminAccounts).set({ sessionToken, sessionExpiresAt, lastLoginAt: new Date(), lastActivityAt: new Date() }).where(eq(adminAccounts.id, admin.id));
    await db.insert(adminSessionEvents).values({ adminId: admin.id, eventType: "login", expiresAt: sessionExpiresAt });
    ctx.res.cookie(ADMIN_SESSION_COOKIE, sessionToken, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: ADMIN_SESSION_DURATION_MS });

    return {
      authenticated: true,
      sessionToken,
      sessionExpiresAt,
      admin: { email: admin.email, fullName: admin.fullName, adminType: admin.adminType },
    } as const;
  }),

  /**
   * Connexion administrateur par email + mot de passe.
   */
  login: publicProcedure
    .input(z.object({
      email: z.string().email().max(320),
      password: z.string().min(1).max(128),
      twoFactorCode: z.string().trim().min(6).max(32).optional(),
    }))
    .mutation(async ({ input, ctx }) => runExclusiveLogin(scopedLoginIdentifier("admin", input.email), async () => {
      const loginIdentifier = scopedLoginIdentifier("admin", input.email);
      // Le compte de direction doit pouvoir récupérer son accès sans être
      // verrouillé par une erreur de saisie ; les autres admins restent protégés.
      const lockoutExempt = isLockoutExempt(input.email);
      if (!lockoutExempt) checkLoginAttempts(loginIdentifier);
      // Sans verrouillage, le ralentissement progressif rend impraticable l'essai massif de mots de passe.
      const slowdown = slowdownDelayMs(loginIdentifier);
      if (slowdown > 0) await new Promise((resolve) => setTimeout(resolve, slowdown));

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      const rows = await db
        .select()
        .from(adminAccounts)
        .where(eq(adminAccounts.email, input.email))
        .limit(1);

      if (rows.length === 0) {
        recordSlowdownFailure(loginIdentifier);
        if (!lockoutExempt) recordFailedAttempt(loginIdentifier);
        else await notifyExemptLoginAttempts(input.email, "identifiants incorrects");
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Email ou mot de passe incorrect." });
      }

      const admin = rows[0];

      if (admin.status !== "active") {
        recordSlowdownFailure(loginIdentifier);
        if (!lockoutExempt) recordFailedAttempt(loginIdentifier);
        else await notifyExemptLoginAttempts(input.email, "compte administrateur désactivé");
        await db.insert(adminSessionEvents).values({ adminId: admin.id, eventType: "login_blocked", expiresAt: null });
        throw new TRPCError({ code: "FORBIDDEN", message: "Ce compte administrateur est désactivé." });
      }

      if (!admin.passwordHash) {
        recordSlowdownFailure(loginIdentifier);
        if (!lockoutExempt) recordFailedAttempt(loginIdentifier);
        else await notifyExemptLoginAttempts(input.email, "mot de passe non configuré");
        await db.insert(adminSessionEvents).values({ adminId: admin.id, eventType: "login_failed", expiresAt: null });
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Email ou mot de passe incorrect." });
      }

      const valid = await bcrypt.compare(input.password, admin.passwordHash);
      if (!valid) {
        recordSlowdownFailure(loginIdentifier);
        if (!lockoutExempt) recordFailedAttempt(loginIdentifier);
        else await notifyExemptLoginAttempts(input.email, "mot de passe incorrect");
        await db.insert(adminSessionEvents).values({ adminId: admin.id, eventType: "login_failed", expiresAt: null });
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Email ou mot de passe incorrect." });
      }

      const twoFactor = await verifyTwoFactor("admin", admin.id, input.twoFactorCode ?? "");
      if (twoFactor.required && !twoFactor.valid) {
        if (input.twoFactorCode) recordSlowdownFailure(loginIdentifier);
        if (input.twoFactorCode && !lockoutExempt) recordFailedAttempt(loginIdentifier);
        if (input.twoFactorCode && lockoutExempt) await notifyExemptLoginAttempts(input.email, "code MFA invalide");
        // Un code non renseigné (TOTP_REQUIRED) n'est pas une tentative échouée : le client va simplement redemander le code.
        if (input.twoFactorCode) await db.insert(adminSessionEvents).values({ adminId: admin.id, eventType: "twofactor_failed", expiresAt: null });
        throw new TRPCError({ code: "UNAUTHORIZED", message: input.twoFactorCode ? "Code 2FA invalide ou déjà utilisé." : "TOTP_REQUIRED" });
      }

      resetLoginAttempts(loginIdentifier);
      resetSlowdown(loginIdentifier);
      if (lockoutExempt) resetExemptLoginAttempts(loginIdentifier);
      const sessionToken = generateSessionToken();
      const sessionExpiresAt = new Date(Date.now() + ADMIN_SESSION_DURATION_MS);

      // La session précédente (autre fenêtre ou appareil) reste valable : une connexion n'en déconnecte plus une autre.
      await keepPreviousPrimary(db, admin);
      await db
        .update(adminAccounts)
        .set({
          sessionToken,
          sessionExpiresAt,
          lastLoginAt: new Date(),
          lastActivityAt: new Date(),
        })
        .where(eq(adminAccounts.id, admin.id));
      await db.insert(adminSessionEvents).values({ adminId: admin.id, eventType: "login", expiresAt: sessionExpiresAt });

      ctx.res.cookie(ADMIN_SESSION_COOKIE, sessionToken, {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
        maxAge: ADMIN_SESSION_DURATION_MS,
      });

      return {
        success: true,
        sessionToken,
        adminType: admin.adminType,
        role: admin.role,
        fullName: admin.fullName,
        email: admin.email,
        requiresPasswordChange: admin.requiresPasswordChange || false,  // Indique si le changement de mot de passe est obligatoire
      };
    })),

  /** État non sensible affichable avant soumission, sans révéler l’existence du compte. */
  loginAttemptStatus: publicProcedure
    .input(z.object({ email: z.string().email().max(320) }))
    .query(({ input }) => {
      if (isLockoutExempt(input.email)) {
        return { exempt: true, remainingAttempts: null, maxAttempts: null, locked: false } as const;
      }
      const status = getLoginAttemptStatus(scopedLoginIdentifier("admin", input.email));
      return {
        exempt: false,
        remainingAttempts: status.remainingAttempts,
        maxAttempts: status.maxAttempts,
        locked: Boolean(status.lockedUntil && status.lockedUntil.getTime() > Date.now()),
      } as const;
    }),

  twoFactorStatus: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1) }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken, { allowPasswordChange: true });
      return getTwoFactorStatus("admin", admin.id);
    }),

  beginTwoFactorEnrollment: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken, { allowPasswordChange: true });
      return beginTwoFactorEnrollment("admin", admin.id, admin.email);
    }),

  confirmTwoFactorEnrollment: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), code: z.string().trim().min(6).max(32) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken, { allowPasswordChange: true });
      return confirmTwoFactorEnrollment("admin", admin.id, input.code);
    }),

  /** Vérifie la session HttpOnly côté serveur pour protéger l’interface admin. */
  me: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).optional() }).optional())
    .query(async ({ ctx, input }) => {
    try {
      let admin;
      try {
        admin = await requireAdminSessionFromCookie(ctx.req.headers.cookie, { allowPasswordChange: true });
      } catch {
        if (!input?.sessionToken) throw new TRPCError({ code: "UNAUTHORIZED", message: "Session administrateur requise." });
        admin = await requireValidAdminSession(input.sessionToken, { allowPasswordChange: true });
      }
      return {
        authenticated: true,
        requiresPasswordChange: admin.requiresPasswordChange,
        admin: { email: admin.email, fullName: admin.fullName, adminType: admin.adminType, role: admin.role },
      } as const;
    } catch {
      return { authenticated: false } as const;
    }
  }),

  /** Renouvelle la session depuis le cookie HttpOnly ou un jeton de compatibilité valide. */
  renewSession: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).optional() }))
    .mutation(async ({ input, ctx }) => {
      let admin;
      try {
        admin = await requireAdminSessionFromCookie(ctx.req.headers.cookie, { allowPasswordChange: true });
      } catch {
        if (!input.sessionToken) throw new TRPCError({ code: "UNAUTHORIZED", message: "Session administrateur requise." });
        admin = await requireValidAdminSession(input.sessionToken, { allowPasswordChange: true });
      }

      const sessionToken = generateSessionToken();
      const sessionExpiresAt = new Date(Date.now() + ADMIN_SESSION_DURATION_MS);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      await keepPreviousPrimary(db, admin);
      await db.update(adminAccounts).set({ sessionToken, sessionExpiresAt, lastActivityAt: new Date() }).where(eq(adminAccounts.id, admin.id));
      await db.insert(adminSessionEvents).values({ adminId: admin.id, eventType: "renewed", expiresAt: sessionExpiresAt });
      ctx.res.cookie(ADMIN_SESSION_COOKIE, sessionToken, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: ADMIN_SESSION_DURATION_MS });
      return { sessionToken, sessionExpiresAt };
    }),

  getSessionHistory: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1) }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken, { allowPasswordChange: true });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      return db.select().from(adminSessionEvents).where(eq(adminSessionEvents.adminId, admin.id)).orderBy(desc(adminSessionEvents.createdAt)).limit(50);
    }),

  /**
   * Journal de sécurité de l'équipe : connexions, échecs et révocations pour tous les comptes admin (même modèle de
   * confiance que le reste de l'administration — voir requireSuperAdminSession). Limité aux événements réellement
   * utiles pour repérer un abus (jamais les changements de mot de passe eux-mêmes, déjà notifiés par e-mail ailleurs).
   */
  listSecurityEvents: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1), days: z.number().int().min(1).max(365).default(30) }))
    .query(async ({ input }) => {
      await requireSuperAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const since = new Date(Date.now() - input.days * 86_400_000);
      const kinds = ["login", "login_failed", "login_blocked", "twofactor_failed", "login_attempts_reset", "revoked_all"] as const;
      const rows = await db
        .select({ id: adminSessionEvents.id, eventType: adminSessionEvents.eventType, createdAt: adminSessionEvents.createdAt, adminEmail: adminAccounts.email, adminFullName: adminAccounts.fullName })
        .from(adminSessionEvents)
        .innerJoin(adminAccounts, eq(adminSessionEvents.adminId, adminAccounts.id))
        .where(and(gte(adminSessionEvents.createdAt, since), inArray(adminSessionEvents.eventType, kinds as unknown as string[])))
        .orderBy(desc(adminSessionEvents.createdAt))
        .limit(300);
      return rows;
    }),

  revokeAllSessions: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1) }))
    .mutation(async ({ input, ctx }) => {
      const admin = await requireValidAdminSession(input.sessionToken, { allowPasswordChange: true });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      await db.insert(adminSessionEvents).values({ adminId: admin.id, eventType: "revoked_all", expiresAt: null });
      await db.update(adminAccounts).set({ sessionToken: null, sessionExpiresAt: null }).where(eq(adminAccounts.id, admin.id));
      await revokeAllKeptSessions(db, admin.id);
      ctx.res.clearCookie(ADMIN_SESSION_COOKIE, { httpOnly: true, secure: true, sameSite: "lax", path: "/" });
      return { success: true };
    }),

  /**
   * Changer son propre mot de passe (admin déjà connecté).
   */
  changePassword: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken, { allowPasswordChange: true });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      if (!admin.passwordHash) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Mot de passe actuel incorrect." });
      }

      const valid = await bcrypt.compare(input.currentPassword, admin.passwordHash);
      if (!valid) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Mot de passe actuel incorrect." });
      }

      const passwordHash = await bcrypt.hash(input.newPassword, 12);
      const now = new Date();
      
      await db.update(adminAccounts).set({ 
        passwordHash,
        passwordChangedAt: now,
        requiresPasswordChange: false  // Marquer que le changement de mot de passe est complété
      }).where(eq(adminAccounts.id, admin.id));

      // Envoyer un email de notification
      try {
        const emailTemplate = getPasswordChangedEmailTemplate({
          adminName: admin.fullName || admin.email,
          adminEmail: admin.email,
          adminType: admin.adminType,
          timestamp: now,
        });

        await sendEmail({
          to: admin.email,
          subject: emailTemplate.subject,
          html: emailTemplate.html,
        });

        console.log(`[Admin Auth] Password change notification sent to admin #${admin.id}`);
      } catch (emailError) {
        console.error(`[Admin Auth] Failed to send password change notification to admin #${admin.id}:`, emailError);
        // Ne pas échouer la mutation si l'email n'est pas envoyé
      }

      return { success: true, message: "Mot de passe mis à jour. Un email de confirmation a été envoyé." };
    }),

  /**
   * Déconnexion.
   */
  logout: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        await db
          .update(adminAccounts)
          .set({ sessionToken: null, sessionExpiresAt: null })
          .where(eq(adminAccounts.sessionToken, input.sessionToken));
        // Déconnexion de CETTE session seulement : les autres fenêtres et appareils restent connectés.
        await revokeKeptSession(db, input.sessionToken);

        ctx.res.clearCookie(ADMIN_SESSION_COOKIE, {
          httpOnly: true,
          secure: true,
          sameSite: "lax",
          path: "/",
        });

        return { success: true, message: "Déconnexion réussie" };
      } catch (err) {
        console.error("[Admin Auth] Logout error:", err);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Erreur lors de la déconnexion" });
      }
    }),

  /** Statistiques globales visibles par tous les administrateurs authentifiés. */
  getGlobalStats: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      await requireSuperAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      const flightTestIds = await (await import("../services/flightTestMarkers")).readFlightTestIds(db); // demandes « Test » : hors compteurs
      const [adminRoleRows, evaluationTotals, flightTotals, insuranceTotals, flightStatusRows] = await Promise.all([
        db.select({ role: adminAccounts.role, status: adminAccounts.status, total: count() }).from(adminAccounts).groupBy(adminAccounts.role, adminAccounts.status),
        db.select({ total: count() }).from(evaluations),
        db.select({ total: count() }).from(flightBookingRequests).where(flightTestIds.length ? notInArray(flightBookingRequests.id, flightTestIds) : undefined),
        db.select({ total: count() }).from(insuranceRequests),
        db.select({ status: flightBookingRequests.status, total: count() }).from(flightBookingRequests).where(flightTestIds.length ? notInArray(flightBookingRequests.id, flightTestIds) : undefined).groupBy(flightBookingRequests.status),
      ]);

      return {
        admins: {
          total: adminRoleRows.reduce((sum, row) => sum + Number(row.total), 0),
          active: adminRoleRows.filter((row) => row.status === "active").reduce((sum, row) => sum + Number(row.total), 0),
          adminsWithCommonRole: adminRoleRows.filter((row) => row.role === "admin").reduce((sum, row) => sum + Number(row.total), 0),
        },
        evaluations: Number(evaluationTotals[0]?.total ?? 0),
        flightRequests: {
          total: Number(flightTotals[0]?.total ?? 0),
          byStatus: flightStatusRows.reduce<Record<string, number>>((acc, row) => { acc[row.status] = Number(row.total); return acc; }, {}),
        },
        insuranceRequests: Number(insuranceTotals[0]?.total ?? 0),
      };
    }),

  /**
   * Lister tous les comptes administrateurs connectés
   */
  listAdmins: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
    }))
    .query(async ({ input }) => {
      await requireSuperAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      const admins = await db
        .select({
          id: adminAccounts.id,
          email: adminAccounts.email,
          fullName: adminAccounts.fullName,
          phone: adminAccounts.phone,
          adminType: adminAccounts.adminType,
          status: adminAccounts.status,
          createdAt: adminAccounts.createdAt,
          lastLoginAt: adminAccounts.lastLoginAt,
        })
        .from(adminAccounts)
        .limit(100);

      return { success: true, admins };
    }),

  /** Remet à zéro le verrouillage mémoire d’un autre compte admin, direction uniquement. */
  resetLoginAttemptCounter: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      adminId: z.number().int().positive(),
    }))
    .mutation(async ({ input }) => {
      const actor = await requireSuperAdminSession(input.sessionToken);
      if (actor.id === input.adminId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Le compteur du super administrateur n’a pas besoin d’être réinitialisé." });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const rows = await db.select({ id: adminAccounts.id, email: adminAccounts.email }).from(adminAccounts).where(eq(adminAccounts.id, input.adminId)).limit(1);
      const target = rows[0];
      if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "Compte administrateur introuvable." });

      resetLoginAttempts(scopedLoginIdentifier("admin", target.email));
      await db.insert(adminSessionEvents).values({ adminId: target.id, eventType: "login_attempts_reset", expiresAt: null });
      return { success: true, message: `Compteur de tentatives réinitialisé pour ${target.email}.` };
    }),

  /**
   * Inviter (créer) un nouveau compte administrateur avec le rôle commun admin et un mot de passe
   * généré automatiquement, envoyé par email.
   */
  inviteAdmin: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      email: z.string().email().max(320),
      fullName: z.string().min(2).max(255),
      phone: z.string().max(50).optional(),
      adminType: z.enum(["evaluation", "accompagnement", "procedures"]),
    }))
    .mutation(async ({ input }) => {
      const inviter = await requireSuperAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      const existing = await db
        .select({ id: adminAccounts.id })
        .from(adminAccounts)
        .where(eq(adminAccounts.email, input.email))
        .limit(1);

      if (existing.length > 0) {
        throw new TRPCError({ code: "CONFLICT", message: "Un compte admin existe déjà avec cet email." });
      }

      // Génère un mot de passe temporaire sécurisé (12 caractères, alphanumérique + symbole).
      const tempPassword = generateSecurePassword();
      const passwordHash = await bcrypt.hash(tempPassword, 12);

      await db.insert(adminAccounts).values({
        email: input.email,
        fullName: input.fullName,
        phone: input.phone,
        adminType: input.adminType,
        role: "admin",
        passwordHash,
        status: "active",
      });

      try {
        const loginUrl = `${process.env.APP_BASE_URL ?? "https://www.3mtravelagency.com"}/admin/login`;
        const htmlContent = `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #1e40af;">Accès Administrateur — 3M TRAVEL AGENCY</h2>
          <p>Bonjour ${esc(input.fullName)},</p>
          <p>${esc(inviter.fullName)} vous a donné accès à l'espace administrateur de 3M TRAVEL AGENCY, avec le rôle <strong>${esc(input.adminType)}</strong>.</p>
          <div style="background-color: #f3f4f6; padding: 16px; border-radius: 8px; margin: 16px 0;">
            <p style="margin: 4px 0;"><strong>Email :</strong> ${esc(input.email)}</p>
            <p style="margin: 4px 0;"><strong>Mot de passe temporaire :</strong> <code style="background:#fff;padding:2px 6px;border-radius:4px;">${esc(tempPassword)}</code></p>
          </div>
          <p>Merci de changer ce mot de passe dès votre première connexion.</p>
          <div style="text-align: center; margin: 24px 0;">
            <a href="${loginUrl}" style="background-color: #1e40af; color: white; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold;">Se connecter</a>
          </div>
          <p style="color: #666;">Si vous ne vous attendiez pas à cet accès, contactez l'équipe 3M TRAVEL AGENCY.</p>
          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;">
          <p style="color: #999; font-size: 12px;">3M TRAVEL AGENCY - Pré-évaluation Visa & Immigration</p>
        </div>`;

        await sendEmail({ to: input.email, subject: "🔐 Votre accès administrateur - 3M TRAVEL AGENCY", html: htmlContent });
      } catch (emailErr) {
        console.error("[Admin Auth] Invite email send failed:", emailErr);
        return {
          success: true,
          emailSent: false,
          tempPassword,
          message: "Compte créé, mais l'email n'a pas pu être envoyé. Communiquez le mot de passe manuellement.",
        };
      }

      return { success: true, emailSent: true, message: "Invitation envoyée avec succès." };
    }),

  /**
   * Réinitialiser le mot de passe d'un administrateur existant et le renvoyer par email.
   */
  resendInvite: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      email: z.string().email().max(320),
      customSubject: z.string().max(255).optional(),
      customBody: z.string().max(5000).optional(),
    }))
    .mutation(async ({ input }) => {
      await requireSuperAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      const rows = await db
        .select()
        .from(adminAccounts)
        .where(eq(adminAccounts.email, input.email))
        .limit(1);

      if (rows.length === 0) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Aucun compte admin avec cet email." });
      }

      const admin = rows[0];
      const newPassword = generateSecurePassword();
      const passwordHash = await bcrypt.hash(newPassword, 12);
      await db.update(adminAccounts).set({ passwordHash }).where(eq(adminAccounts.id, admin.id));

      try {
        const loginUrl = `${process.env.APP_BASE_URL ?? "https://www.3mtravelagency.com"}/admin/login`;
        const subject = input.customSubject || "🔐 Nouveau mot de passe — Accès administrateur 3M TRAVEL AGENCY";
        const bodyText = input.customBody
          ? input.customBody.replace(/\{inviteLink\}/g, loginUrl)
          : `Voici votre nouveau mot de passe temporaire pour accéder à l'espace administrateur.`;
        const htmlContent = `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #1e40af;">Nouveau mot de passe — 3M TRAVEL AGENCY</h2>
          <p>Bonjour ${esc(admin.fullName)},</p>
          <p style="white-space: pre-line;">${esc(bodyText)}</p>
          <div style="background-color: #f3f4f6; padding: 16px; border-radius: 8px; margin: 16px 0;">
            <p style="margin: 4px 0;"><strong>Email :</strong> ${esc(admin.email)}</p>
            <p style="margin: 4px 0;"><strong>Nouveau mot de passe :</strong> <code style="background:#fff;padding:2px 6px;border-radius:4px;">${esc(newPassword)}</code></p>
          </div>
          <div style="text-align: center; margin: 24px 0;">
            <a href="${loginUrl}" style="background-color: #1e40af; color: white; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold;">Se connecter</a>
          </div>
          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;">
          <p style="color: #999; font-size: 12px;">3M TRAVEL AGENCY - Pré-évaluation Visa & Immigration</p>
        </div>`;

        await sendEmail({ to: input.email, subject, html: htmlContent });
      } catch (emailErr) {
        console.error("[Admin Auth] Resend invite email failed:", emailErr);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Échec de l'envoi de l'email." });
      }

      return { success: true, message: "Nouveau mot de passe envoyé par email." };
    }),

  /**
   * Réinitialise les identifiants de tous les comptes admin.
   * Aucun mot de passe n’est retourné : chaque mot de passe temporaire est
   * transmis uniquement à l’adresse e-mail déjà enregistrée du compte.
   */
  resetAllPasswords: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .mutation(async ({ input }) => {
      await requireSuperAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      const admins = await db.select().from(adminAccounts).limit(200);
      if (admins.length === 0) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Aucun compte administrateur à réinitialiser." });
      }

      const loginUrl = `${process.env.APP_BASE_URL ?? "https://www.3mtravelagency.com"}/admin/login`;
      let resetCount = 0;
      let emailFailureCount = 0;
      const fallbackCredentials: { email: string; tempPassword: string }[] = [];

      for (const admin of admins) {
        const temporaryPassword = generateSecurePassword();
        const passwordHash = await bcrypt.hash(temporaryPassword, 12);

        await db.update(adminAccounts).set({
          passwordHash,
          requiresPasswordChange: true,
          passwordChangedAt: null,
          resetToken: null,
          resetTokenExpiresAt: null,
          sessionToken: null,
          sessionExpiresAt: null,
        }).where(eq(adminAccounts.id, admin.id));
        await revokeAllKeptSessions(db, admin.id);
        resetCount += 1;

        try {
          await sendEmail({
            to: admin.email,
            subject: "🔐 Réinitialisation de votre accès administrateur — 3M TRAVEL AGENCY",
            html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#172033">
              <h2 style="color:#1e40af">Réinitialisation de votre accès administrateur</h2>
              <p>Bonjour ${esc(admin.fullName || admin.email)},</p>
              <p>Le mot de passe de votre compte administrateur 3M TRAVEL AGENCY a été réinitialisé par un administrateur autorisé.</p>
              <p><strong>Adresse :</strong> ${esc(admin.email)}</p>
              <p><strong>Mot de passe temporaire :</strong> <code style="background:#f3f4f6;padding:6px 8px;border-radius:6px">${esc(temporaryPassword)}</code></p>
              <p>Vous devrez choisir un nouveau mot de passe dès votre première connexion.</p>
              <p><a href="${loginUrl}" style="display:inline-block;background:#1e40af;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:700">Se connecter</a></p>
              <p style="color:#6b7280;font-size:12px">Ne partagez jamais ce message. Si vous n’êtes pas à l’origine de cette demande, contactez la direction.</p>
            </div>`,
          });
        } catch (emailError) {
          emailFailureCount += 1;
          fallbackCredentials.push({ email: admin.email, tempPassword: temporaryPassword });
          console.error(`[Admin Auth] Échec d’envoi du mot de passe temporaire pour le compte ${admin.id}:`, emailError);
        }
      }

      return {
        success: true,
        resetCount,
        emailFailureCount,
        fallbackCredentials,
        message: emailFailureCount === 0
          ? "Les mots de passe administrateurs ont été réinitialisés et envoyés individuellement par e-mail."
          : `${resetCount} mot(s) de passe réinitialisé(s). Les e-mails de secours sont affichés ci-dessous en raison d'une restriction de livraison.`,
      };
    }),

  /**
   * Désactive (suspend) un compte administrateur.
   * Utilise un soft-disable : le compte peut être réactivé si nécessaire.
   */
  deactivateAdmin: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      adminId: z.number().int().positive(),
    }))
    .mutation(async ({ input }) => {
      const actor = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      if (actor.id === input.adminId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Vous ne pouvez pas désactiver votre propre compte." });
      }

      const rows = await db.select({ id: adminAccounts.id, email: adminAccounts.email })
        .from(adminAccounts)
        .where(eq(adminAccounts.id, input.adminId))
        .limit(1);

      if (rows.length === 0) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Compte administrateur introuvable." });
      }

      await db.update(adminAccounts)
        .set({ status: "suspended" })
        .where(eq(adminAccounts.id, input.adminId));

      return { success: true, message: `Compte ${rows[0].email} désactivé.` };
    }),
});

/**
 * Génère un mot de passe temporaire lisible mais sécurisé
 * (12 caractères : lettres majuscules/minuscules, chiffres, 1 symbole).
 */
function generateSecurePassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%*?";
  const all = upper + lower + digits;

  let pwd = "";
  pwd += upper[randomInt(upper.length)];
  pwd += lower[randomInt(lower.length)];
  pwd += digits[randomInt(digits.length)];
  pwd += symbols[randomInt(symbols.length)];
  for (let i = 0; i < 8; i++) {
    pwd += all[randomInt(all.length)];
  }
  const chars = pwd.split("");
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
