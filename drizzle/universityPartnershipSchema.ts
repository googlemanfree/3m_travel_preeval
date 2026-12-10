import { boolean, index, int, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

/**
 * Demandes de partenariat des établissements d'enseignement (page /universites-partenaires).
 * Table additive, créée au premier usage (CREATE TABLE IF NOT EXISTS, voir server/services/universityPartnershipStore.ts) :
 * aucune migration manuelle. Une demande ne publie rien : la vitrine lit uniquement le catalogue études (study_institutions).
 */
export const universityPartnershipRequests = mysqlTable("university_partnership_requests", {
  id: int("id").autoincrement().primaryKey(),
  institutionName: varchar("institution_name", { length: 255 }).notNull(),
  countryCode: varchar("country_code", { length: 2 }).notNull(),
  city: varchar("city", { length: 120 }),
  website: varchar("website", { length: 300 }),
  institutionKind: varchar("institution_kind", { length: 32 }).notNull(),
  publicPrivate: varchar("public_private", { length: 8 }),
  contactName: varchar("contact_name", { length: 160 }).notNull(),
  contactRole: varchar("contact_role", { length: 160 }),
  email: varchar("email", { length: 320 }).notNull(),
  phone: varchar("phone", { length: 50 }),
  programs: text("programs"),
  intakes: varchar("intakes", { length: 300 }),
  interests: varchar("interests", { length: 200 }).notNull(),
  message: text("message"),
  displayConsent: boolean("display_consent").default(false).notNull(),
  locale: varchar("locale", { length: 2 }).default("fr").notNull(),
  status: varchar("status", { length: 32 }).default("submitted").notNull(),
  adminNote: text("admin_note"),
  linkedInstitutionId: int("linked_institution_id"),
  sourceIp: varchar("source_ip", { length: 64 }),
  privacyConsentAt: timestamp("privacy_consent_at").notNull(),
  reviewedAt: timestamp("reviewed_at"),
  reviewedBy: varchar("reviewed_by", { length: 320 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  index("idx_university_requests_status").on(table.status, table.createdAt),
  index("idx_university_requests_email").on(table.email),
]);

export type UniversityPartnershipRequestRow = typeof universityPartnershipRequests.$inferSelect;

/**
 * Liens privés de suivi remis par 3M à un établissement partenaire (page /universites-partenaires/suivi).
 * Table additive (migration 0103), créée aussi au premier usage (server/services/universityPartnerLinkStore.ts).
 * Seul le hachage du jeton est conservé ; un nouveau lien révoque les précédents de la même demande.
 */
export const universityPartnerLinks = mysqlTable("university_partner_links", {
  id: int("id").autoincrement().primaryKey(),
  requestId: int("request_id").notNull(),
  tokenHash: varchar("token_hash", { length: 128 }).notNull(),
  createdBy: varchar("created_by", { length: 320 }),
  expiresAt: timestamp("expires_at").notNull(),
  revokedAt: timestamp("revoked_at"),
  lastUsedAt: timestamp("last_used_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("uq_university_partner_links_token").on(table.tokenHash),
  index("idx_university_partner_links_request").on(table.requestId),
]);

export type UniversityPartnerLinkRow = typeof universityPartnerLinks.$inferSelect;
