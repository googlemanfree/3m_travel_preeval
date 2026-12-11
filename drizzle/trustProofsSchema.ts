import { index, int, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

/**
 * Éléments de preuve publiés sur la page « Preuves et confiance » (shared/trustProofs.ts) : résultats de candidats et
 * références partenaires, chacun avec la preuve de l'accord écrit de la personne ou de l'organisation concernée.
 * Table additive, créée au premier usage (CREATE TABLE IF NOT EXISTS, voir server/services/trustProofsStore.ts) :
 * aucune migration manuelle. Seuls les éléments au statut « published » sont lus par la page publique.
 */
export const trustProofItems = mysqlTable("trust_proof_items", {
  id: int("id").autoincrement().primaryKey(),
  kind: varchar("kind", { length: 16 }).notNull(),
  category: varchar("category", { length: 32 }).notNull(),
  /** Résultat : nom complet du candidat (jamais exposé) ; partenaire : nom de l'organisation (affiché). */
  subjectName: varchar("subject_name", { length: 160 }).notNull(),
  nameDisplay: varchar("name_display", { length: 24 }).default("first_name_initial").notNull(),
  destination: varchar("destination", { length: 100 }),
  detailFr: varchar("detail_fr", { length: 240 }),
  detailEn: varchar("detail_en", { length: 240 }),
  quoteFr: text("quote_fr"),
  quoteEn: text("quote_en"),
  resultMonth: varchar("result_month", { length: 7 }),
  logoUrl: varchar("logo_url", { length: 500 }),
  website: varchar("website", { length: 300 }),
  consentChannel: varchar("consent_channel", { length: 32 }).notNull(),
  consentDate: varchar("consent_date", { length: 10 }).notNull(),
  consentProof: varchar("consent_proof", { length: 500 }).notNull(),
  logoConsent: int("logo_consent").default(0).notNull(),
  dossierReference: varchar("dossier_reference", { length: 60 }),
  status: varchar("status", { length: 16 }).default("draft").notNull(),
  sortOrder: int("sort_order").default(0).notNull(),
  createdBy: varchar("created_by", { length: 320 }),
  publishedBy: varchar("published_by", { length: 320 }),
  publishedAt: timestamp("published_at"),
  history: text("history"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  index("idx_trust_proof_status").on(table.status, table.kind, table.sortOrder),
]);

export type TrustProofItemRow = typeof trustProofItems.$inferSelect;
