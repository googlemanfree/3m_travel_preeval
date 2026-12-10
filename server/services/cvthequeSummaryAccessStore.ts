import { sql } from "drizzle-orm";
import { summaryDownloads } from "../../drizzle/cvthequeSummaryAccessSchema";
import { logger } from "../_core/logger";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Tables additives créées au premier usage : la publication ne demande aucune migration manuelle. */
const REQUESTS_DDL = `CREATE TABLE IF NOT EXISTS cvtheque_summary_requests (
  id INT AUTO_INCREMENT PRIMARY KEY, cvthequeProfileId INT NOT NULL, profileId INT NOT NULL, candidateId INT NOT NULL,
  organizationId INT NOT NULL, requestedByAccountId INT NOT NULL, requestedByName VARCHAR(255) NULL, requestMessage TEXT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending', reviewNote TEXT NULL, reviewedByAdminId INT NULL, reviewedByName VARCHAR(320) NULL,
  reviewedAt TIMESTAMP NULL, candidateNotifiedAt TIMESTAMP NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cvtheque_summary_request (cvthequeProfileId, organizationId),
  KEY idx_cvtheque_summary_requests_status (status), KEY idx_cvtheque_summary_requests_candidate (candidateId)
)`;

const DOWNLOADS_DDL = `CREATE TABLE IF NOT EXISTS placement_summary_downloads (
  id INT AUTO_INCREMENT PRIMARY KEY, profileId INT NOT NULL, candidateId INT NOT NULL, organizationId INT NOT NULL,
  accountId INT NOT NULL, accountName VARCHAR(255) NULL, source VARCHAR(16) NOT NULL, requestId INT NULL, submissionId INT NULL,
  locale VARCHAR(8) NOT NULL DEFAULT 'fr', createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_placement_summary_downloads_profile (profileId), KEY idx_placement_summary_downloads_request (requestId)
)`;

let ensured = false;
export async function ensureSummaryAccessTables(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(REQUESTS_DDL));
  await db.execute(sql.raw(DOWNLOADS_DDL));
  ensured = true;
}
export const resetSummaryAccessGuardForTests = () => { ensured = false; };

export type SummaryDownloadInput = {
  profileId: number;
  candidateId: number;
  organizationId: number;
  accountId: number;
  accountName?: string | null;
  source: "cvtheque" | "submission";
  requestId?: number | null;
  submissionId?: number | null;
  locale?: string | null;
};

/**
 * Trace un téléchargement de fiche synthèse par un recruteur. Comme le journal de confidentialité, l'échec d'écriture
 * est journalisé sans bloquer le téléchargement déjà autorisé.
 */
export async function recordSummaryDownload(db: Db, input: SummaryDownloadInput): Promise<void> {
  try {
    await ensureSummaryAccessTables(db);
    await db.insert(summaryDownloads).values({
      profileId: input.profileId,
      candidateId: input.candidateId,
      organizationId: input.organizationId,
      accountId: input.accountId,
      accountName: input.accountName?.slice(0, 255) ?? null,
      source: input.source,
      requestId: input.requestId ?? null,
      submissionId: input.submissionId ?? null,
      locale: input.locale === "en" ? "en" : "fr",
    });
  } catch (error) {
    logger.error("placement_summary.download_trace_failed", { profileId: input.profileId, organizationId: input.organizationId }, error);
  }
}
