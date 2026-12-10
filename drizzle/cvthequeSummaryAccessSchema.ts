import { index, int, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

/**
 * Autorisation, par 3M, de remettre la fiche synthèse d'un profil de la CVthèque à une organisation de recruteurs.
 * Une ligne par (fiche CVthèque, organisation). Tables additives, créées au premier usage
 * (CREATE TABLE IF NOT EXISTS, voir server/services/cvthequeSummaryAccessStore.ts) : aucune migration manuelle.
 */
export const cvthequeSummaryRequests = mysqlTable("cvtheque_summary_requests", {
  id: int("id").autoincrement().primaryKey(),
  cvthequeProfileId: int("cvthequeProfileId").notNull(),
  profileId: int("profileId").notNull(),
  candidateId: int("candidateId").notNull(),
  organizationId: int("organizationId").notNull(),
  requestedByAccountId: int("requestedByAccountId").notNull(),
  requestedByName: varchar("requestedByName", { length: 255 }),
  requestMessage: text("requestMessage"),
  status: varchar("status", { length: 16 }).default("pending").notNull(),
  reviewNote: text("reviewNote"),
  reviewedByAdminId: int("reviewedByAdminId"),
  reviewedByName: varchar("reviewedByName", { length: 320 }),
  reviewedAt: timestamp("reviewedAt"),
  candidateNotifiedAt: timestamp("candidateNotifiedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [
  uniqueIndex("uq_cvtheque_summary_request").on(table.cvthequeProfileId, table.organizationId),
  index("idx_cvtheque_summary_requests_status").on(table.status),
  index("idx_cvtheque_summary_requests_candidate").on(table.candidateId),
]);

/** Journal des téléchargements de fiches synthèse par les recruteurs : qui, quand, quelle langue, par quel accès. */
export const summaryDownloads = mysqlTable("placement_summary_downloads", {
  id: int("id").autoincrement().primaryKey(),
  profileId: int("profileId").notNull(),
  candidateId: int("candidateId").notNull(),
  organizationId: int("organizationId").notNull(),
  accountId: int("accountId").notNull(),
  accountName: varchar("accountName", { length: 255 }),
  source: varchar("source", { length: 16 }).notNull(),
  requestId: int("requestId"),
  submissionId: int("submissionId"),
  locale: varchar("locale", { length: 8 }).default("fr").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("idx_placement_summary_downloads_profile").on(table.profileId),
  index("idx_placement_summary_downloads_request").on(table.requestId),
]);

export type CvthequeSummaryRequest = typeof cvthequeSummaryRequests.$inferSelect;
export type SummaryDownload = typeof summaryDownloads.$inferSelect;
