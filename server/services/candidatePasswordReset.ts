/**
 * Réinitialisation du mot de passe d'un candidat par l'agence.
 * Le mot de passe provisoire est affiché une seule fois à l'administrateur ; il n'est jamais journalisé ni envoyé par e-mail.
 * Le candidat doit en choisir un nouveau à sa première connexion, et le provisoire expire au bout de 7 jours.
 * Stockage de l'obligation de changement dans agency_settings (« candidate_password_change:<id> »), sans migration.
 */
import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { candidates } from "../../drizzle/schema";
import { CANDIDATE_PASSWORD_MIN_LENGTH, TEMPORARY_PASSWORD_VALID_DAYS, candidatePasswordError, generateTemporaryPassword } from "../../shared/candidatePasswordPolicy";
import type { getDb } from "../db";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const key = (candidateId: number) => `candidate_password_change:${candidateId}`;

export type PasswordChangeRequirement = { setAt: string; expiresAt: string; by: string };

export async function readPasswordChangeRequirement(db: Db, candidateId: number): Promise<PasswordChangeRequirement | null> {
  const raw = await readDraftSetting(db, key(candidateId));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PasswordChangeRequirement>;
    return value.expiresAt && value.setAt ? { setAt: value.setAt, expiresAt: value.expiresAt, by: value.by ?? "" } : null;
  } catch {
    return null;
  }
}

export async function clearPasswordChangeRequirement(db: Db, candidateId: number): Promise<void> {
  await writeDraftSetting(db, key(candidateId), "");
}

export const isTemporaryPasswordExpired = (requirement: PasswordChangeRequirement, now: Date = new Date()) => new Date(requirement.expiresAt).getTime() < now.getTime();

export async function resetCandidatePassword(db: Db, candidateId: number, adminEmail: string, options: { customPassword?: string | null } = {}) {
  const [candidate] = await db.select({ id: candidates.id, fullName: candidates.fullName, email: candidates.email, emailVerified: candidates.emailVerified, deletedAt: candidates.deletedAt }).from(candidates).where(eq(candidates.id, candidateId)).limit(1);
  if (!candidate) throw new TRPCError({ code: "NOT_FOUND", message: "Ce dossier n'a pas encore de compte client : il n'y a pas de mot de passe à réinitialiser." });
  if (candidate.deletedAt) throw new TRPCError({ code: "FORBIDDEN", message: "Ce compte est dans la corbeille : restaurez-le avant de réinitialiser son mot de passe." });
  const custom = options.customPassword?.trim() || null;
  if (custom) {
    const error = candidatePasswordError(custom);
    if (error) throw new TRPCError({ code: "BAD_REQUEST", message: error });
  }
  const password = custom ?? generateTemporaryPassword((max) => randomInt(max));
  const passwordHash = await bcrypt.hash(password, 12);
  // Un éventuel lien « mot de passe oublié » déjà émis est annulé : un seul moyen d'entrer, celui que l'agence vient de donner.
  await db.update(candidates).set({ passwordHash, passwordResetToken: null, passwordResetExpiresAt: null }).where(eq(candidates.id, candidateId));
  const now = new Date();
  const requirement: PasswordChangeRequirement = { setAt: now.toISOString(), expiresAt: new Date(now.getTime() + TEMPORARY_PASSWORD_VALID_DAYS * 86_400_000).toISOString(), by: adminEmail };
  await writeDraftSetting(db, key(candidateId), JSON.stringify(requirement));
  return { password, generated: !custom, candidateName: candidate.fullName, email: candidate.email, emailVerified: candidate.emailVerified, expiresAt: requirement.expiresAt, minLength: CANDIDATE_PASSWORD_MIN_LENGTH };
}
