import { sql } from "drizzle-orm";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Table additive créée au premier usage : la publication ne demande aucune migration manuelle (drizzle/trustProofsSchema.ts). */
export const TRUST_PROOF_ITEMS_DDL = `CREATE TABLE IF NOT EXISTS trust_proof_items (
  id INT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(16) NOT NULL, category VARCHAR(32) NOT NULL, subject_name VARCHAR(160) NOT NULL,
  name_display VARCHAR(24) NOT NULL DEFAULT 'first_name_initial', destination VARCHAR(100) NULL, detail_fr VARCHAR(240) NULL,
  detail_en VARCHAR(240) NULL, quote_fr TEXT NULL, quote_en TEXT NULL, result_month VARCHAR(7) NULL, logo_url VARCHAR(500) NULL,
  website VARCHAR(300) NULL, consent_channel VARCHAR(32) NOT NULL, consent_date VARCHAR(10) NOT NULL, consent_proof VARCHAR(500) NOT NULL,
  logo_consent INT NOT NULL DEFAULT 0, dossier_reference VARCHAR(60) NULL, status VARCHAR(16) NOT NULL DEFAULT 'draft',
  sort_order INT NOT NULL DEFAULT 0, created_by VARCHAR(320) NULL, published_by VARCHAR(320) NULL, published_at TIMESTAMP NULL,
  history TEXT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_trust_proof_status (status, kind, sort_order)
)`;

let ensured = false;
export async function ensureTrustProofItemsTable(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(TRUST_PROOF_ITEMS_DDL));
  ensured = true;
}
export const resetTrustProofItemsGuardForTests = () => { ensured = false; };
