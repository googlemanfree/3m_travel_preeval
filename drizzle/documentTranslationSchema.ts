import { boolean, index, int, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

/**
 * Traduction des pièces d'un dossier (fiche 360) : une ligne par pièce (type de pièce du dossier) et par langue cible.
 * Table additive : ne modifie ni `case_documents`, ni `document_requirements`, ni `candidate_files`.
 * Elle est créée au premier usage (CREATE TABLE IF NOT EXISTS, voir server/services/documentTranslationStore.ts) :
 * aucune migration manuelle n'est nécessaire.
 */
export const documentTranslations = mysqlTable("document_translations", {
  id: int("id").autoincrement().primaryKey(),
  caseId: int("caseId").notNull(),
  candidateId: int("candidateId"),
  requirementId: int("requirementId"),
  documentType: varchar("documentType", { length: 100 }).notNull(),
  sourceLanguage: varchar("sourceLanguage", { length: 8 }).default("fr").notNull(),
  targetLanguage: varchar("targetLanguage", { length: 8 }).notNull(),
  status: varchar("status", { length: 16 }).default("a_traduire").notNull(),
  certified: boolean("certified").default(false).notNull(),
  translatedText: text("translatedText"),
  translatedFileKey: varchar("translatedFileKey", { length: 512 }),
  translatedFileName: varchar("translatedFileName", { length: 255 }),
  translatedMimeType: varchar("translatedMimeType", { length: 100 }),
  translatorName: varchar("translatorName", { length: 255 }),
  note: text("note"),
  validatedByAdminId: int("validatedByAdminId"),
  validatedByName: varchar("validatedByName", { length: 320 }),
  validatedAt: timestamp("validatedAt"),
  updatedByName: varchar("updatedByName", { length: 320 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [
  uniqueIndex("uq_document_translation").on(table.caseId, table.documentType, table.targetLanguage),
  index("idx_document_translations_candidate").on(table.candidateId),
]);

export type DocumentTranslation = typeof documentTranslations.$inferSelect;
