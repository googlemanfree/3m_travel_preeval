import { eq, inArray, sql } from "drizzle-orm";
import { cases } from "../../drizzle/caseTrackingSchema";
import { documentTranslations, type DocumentTranslation } from "../../drizzle/documentTranslationSchema";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Table additive créée au premier usage : la publication ne demande aucune migration manuelle. */
const DDL = `CREATE TABLE IF NOT EXISTS document_translations (
  id INT AUTO_INCREMENT PRIMARY KEY, caseId INT NOT NULL, candidateId INT NULL, requirementId INT NULL, documentType VARCHAR(100) NOT NULL,
  sourceLanguage VARCHAR(8) NOT NULL DEFAULT 'fr', targetLanguage VARCHAR(8) NOT NULL, status VARCHAR(16) NOT NULL DEFAULT 'a_traduire',
  certified BOOLEAN NOT NULL DEFAULT FALSE, translatedText TEXT NULL, translatedFileKey VARCHAR(512) NULL, translatedFileName VARCHAR(255) NULL,
  translatedMimeType VARCHAR(100) NULL, translatorName VARCHAR(255) NULL, note TEXT NULL, validatedByAdminId INT NULL, validatedByName VARCHAR(320) NULL,
  validatedAt TIMESTAMP NULL, updatedByName VARCHAR(320) NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_document_translation (caseId, documentType, targetLanguage), KEY idx_document_translations_candidate (candidateId)
)`;

let ensured = false;
export async function ensureDocumentTranslationTable(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(DDL));
  ensured = true;
}
export const resetDocumentTranslationGuardForTests = () => { ensured = false; };

export async function listCaseTranslations(db: Db, caseId: number): Promise<DocumentTranslation[]> {
  await ensureDocumentTranslationTable(db);
  return db.select().from(documentTranslations).where(eq(documentTranslations.caseId, caseId)).orderBy(documentTranslations.documentType, documentTranslations.targetLanguage);
}

/** Traductions de tous les dossiers d'un candidat (fiche synthèse) : uniquement les champs utiles à la mention. */
export async function listCandidateTranslationsForSummary(db: Db, candidateId: number) {
  await ensureDocumentTranslationTable(db);
  const caseRows = await db.select({ id: cases.id }).from(cases).where(eq(cases.candidateId, candidateId)).limit(50);
  const caseIds = caseRows.map((row) => row.id);
  if (caseIds.length === 0) return [];
  return db
    .select({ documentType: documentTranslations.documentType, targetLanguage: documentTranslations.targetLanguage, status: documentTranslations.status, certified: documentTranslations.certified })
    .from(documentTranslations)
    .where(inArray(documentTranslations.caseId, caseIds))
    .limit(500);
}
