/**
 * Audit des bilans déjà envoyés dont le texte désigne un autre client que celui du dossier (reste d'un autre dossier).
 * Lecture seule : chaque cas est à rouvrir et corriger par un conseiller. Même règle que la relecture automatique (shared/bilanReview.ts).
 */
import { eq, desc, isNull, and } from "drizzle-orm";
import { applications } from "../../drizzle/schema";
import { bilanPlainText } from "../../shared/bilanContent";
import { foreignNameIn } from "../../shared/bilanReview";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type BilanNameMismatch = { ref: string; fullName: string; dossierNumber: string; phone: string; foundName: string; strong: boolean; updatedAt: string | null };

/** Texte du bilan libre enregistré dans le dossier (null s'il n'y en a pas). */
export function storedBilanText(scoringDetails: string | null | undefined): string | null {
  try {
    const details = JSON.parse(scoringDetails || "{}") as { adminDraft?: { bilanHtml?: unknown } };
    const html = details.adminDraft?.bilanHtml;
    return typeof html === "string" && html.trim() ? (html.includes("<") ? bilanPlainText(html) : html) : null;
  } catch {
    return null;
  }
}

export function findBilanNameMismatch(row: { id: number; fullName: string; dossierNumber: string; whatsappNumber?: string | null; scoringDetails: string | null; updatedAt?: Date | null }): BilanNameMismatch | null {
  const text = storedBilanText(row.scoringDetails);
  if (!text) return null;
  const foreign = foreignNameIn(text, row.fullName);
  return foreign ? { ref: `online_${row.id}`, fullName: row.fullName, dossierNumber: row.dossierNumber, phone: row.whatsappNumber ?? "", foundName: foreign.name, strong: foreign.strong, updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null } : null;
}

export async function loadBilanNameMismatches(db: Db): Promise<BilanNameMismatch[]> {
  const rows = await db.select({ id: applications.id, fullName: applications.fullName, dossierNumber: applications.dossierNumber, whatsappNumber: applications.whatsappNumber, scoringDetails: applications.scoringDetails, updatedAt: applications.updatedAt })
    .from(applications).where(and(eq(applications.evaluationDeliveryStatus, "sent"), isNull(applications.deletedAt))).orderBy(desc(applications.updatedAt)).limit(3000);
  return rows.flatMap((row) => findBilanNameMismatch(row) ?? []).sort((a, b) => Number(b.strong) - Number(a.strong));
}
