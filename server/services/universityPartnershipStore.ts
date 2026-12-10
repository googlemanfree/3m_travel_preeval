import { sql } from "drizzle-orm";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Table additive créée au premier usage : la publication ne demande aucune migration manuelle. */
export const UNIVERSITY_REQUESTS_DDL = `CREATE TABLE IF NOT EXISTS university_partnership_requests (
  id INT AUTO_INCREMENT PRIMARY KEY, institution_name VARCHAR(255) NOT NULL, country_code VARCHAR(2) NOT NULL, city VARCHAR(120) NULL,
  website VARCHAR(300) NULL, institution_kind VARCHAR(32) NOT NULL, public_private VARCHAR(8) NULL, contact_name VARCHAR(160) NOT NULL,
  contact_role VARCHAR(160) NULL, email VARCHAR(320) NOT NULL, phone VARCHAR(50) NULL, programs TEXT NULL, intakes VARCHAR(300) NULL,
  interests VARCHAR(200) NOT NULL, message TEXT NULL, display_consent BOOLEAN NOT NULL DEFAULT FALSE, locale VARCHAR(2) NOT NULL DEFAULT 'fr',
  status VARCHAR(32) NOT NULL DEFAULT 'submitted', admin_note TEXT NULL, linked_institution_id INT NULL, source_ip VARCHAR(64) NULL,
  privacy_consent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, reviewed_at TIMESTAMP NULL, reviewed_by VARCHAR(320) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_university_requests_status (status, created_at), KEY idx_university_requests_email (email)
)`;

let ensured = false;
export async function ensureUniversityRequestsTable(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(UNIVERSITY_REQUESTS_DDL));
  ensured = true;
}
export const resetUniversityRequestsGuardForTests = () => { ensured = false; };
