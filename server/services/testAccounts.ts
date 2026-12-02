import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, inArray, isNull, like } from "drizzle-orm";
import { agencyDossiers, candidates } from "../../drizzle/schema";
import { buildTemporaryPassword, buildTestIdentity, isManagedTestEmail } from "../../shared/testAccounts";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type CreatedTestAccount = { candidateId: number; agencyDossierId: number; dossierNumber: string; email: string; fullName: string; temporaryPassword: string };

/**
 * Crée un compte candidat de test (e-mail vérifié, portrait marqué vérifié) et un dossier d'agence payé, protocole N°01 NON signé :
 * l'équipe peut ainsi essayer la signature du N°01, les paiements et le second protocole depuis l'espace client.
 * Le mot de passe provisoire est renvoyé une seule fois, jamais conservé en clair.
 */
export async function createTestAccount(db: Db, adminEmail: string, now = new Date()): Promise<CreatedTestAccount> {
  const identity = buildTestIdentity(randomBytes(3).toString("hex"));
  const temporaryPassword = buildTemporaryPassword(randomBytes(12));
  const passwordHash = await bcrypt.hash(temporaryPassword, 12);
  const dossier: any = await db.insert(agencyDossiers).values({
    fullName: identity.fullName, email: identity.email, phone: "+237600000000", destination: "Canada", visaType: "travail",
    createdByAdmin: adminEmail, initialPaymentStatus: "paid", lastStatusChangeAt: now,
  } as never);
  const agencyDossierId = Number(dossier[0]?.insertId ?? dossier.insertId);
  const dossierNumber = `3M-AGN-${String(agencyDossierId).padStart(4, "0")}`;
  const created: any = await db.insert(candidates).values({
    fullName: identity.fullName, email: identity.email, passwordHash, phone: "+237600000000", destination: "canada",
    preferredDestinations: JSON.stringify(["Canada"]), visaType: "travail", dossierStatus: "documents", emailVerified: true,
    activeDossierNumber: dossierNumber, activeDossierSetAt: now,
    avatarVerificationStatus: "verified", avatarVerificationMethod: "gallery", avatarVerifiedAt: now,
    evaluationDeclarationStatus: "validated", evaluationDeclaredAt: now, evaluationReviewedAt: now,
    evaluationReviewNote: "Compte de test créé par l'équipe (aucune donnée réelle).",
  } as never);
  const candidateId = Number(created[0]?.insertId ?? created.insertId);
  return { candidateId, agencyDossierId, dossierNumber, email: identity.email, fullName: identity.fullName, temporaryPassword };
}

/** Comptes de test gérés (adresse stricte), pas encore archivés. Lecture seule. */
export async function listTestAccounts(db: Db) {
  const rows = await db.select({ id: candidates.id, email: candidates.email, fullName: candidates.fullName, createdAt: candidates.createdAt, activeDossierNumber: candidates.activeDossierNumber })
    .from(candidates).where(and(like(candidates.email, "test.%@example.invalid"), isNull(candidates.deletedAt))).limit(200);
  return rows.filter((row) => isManagedTestEmail(row.email));
}

/**
 * Archive (suppression douce, réversible) les comptes de test gérés et leurs dossiers d'agence. Ne touche JAMAIS un compte dont l'adresse
 * n'est pas strictement « test.xxxxxx@example.invalid ». Aucune donnée n'est effacée.
 */
export async function archiveTestAccounts(db: Db, adminEmail: string, now = new Date()): Promise<{ accounts: number; dossiers: number }> {
  const accounts = await listTestAccounts(db);
  if (accounts.length === 0) return { accounts: 0, dossiers: 0 };
  const emails = accounts.map((account) => account.email.toLowerCase());
  const reason = "Compte de test archivé par l'équipe";
  await db.update(candidates).set({ deletedAt: now, deletedBy: adminEmail, deletionReason: reason }).where(inArray(candidates.id, accounts.map((account) => account.id)));
  const dossiers = await db.select({ id: agencyDossiers.id, email: agencyDossiers.email }).from(agencyDossiers).where(and(like(agencyDossiers.email, "test.%@example.invalid"), isNull(agencyDossiers.deletedAt)));
  const mine = dossiers.filter((dossier) => emails.includes(dossier.email.toLowerCase()) && isManagedTestEmail(dossier.email));
  if (mine.length) await db.update(agencyDossiers).set({ deletedAt: now, deletedBy: adminEmail, deletionReason: reason }).where(inArray(agencyDossiers.id, mine.map((dossier) => dossier.id)));
  return { accounts: accounts.length, dossiers: mine.length };
}
