/**
 * Dates de validité des relevés bancaires saisies par l'équipe, une ligne par pièce de la checklist d'un dossier
 * (document_requirements). Table additive créée au premier usage : aucune migration manuelle, aucune table existante modifiée.
 * Les étapes d'alerte déjà envoyées (candidat, équipe) sont gardées sur la ligne ; une nouvelle date les remet à zéro.
 */
import { sql } from "drizzle-orm";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const BANK_STATEMENT_VALIDITY_DDL = `CREATE TABLE IF NOT EXISTS bank_statement_validity (
  id INT AUTO_INCREMENT PRIMARY KEY,
  caseId INT NOT NULL, requirementId INT NOT NULL, candidateId INT NULL,
  caseNumber VARCHAR(64) NULL, candidateName VARCHAR(255) NULL, documentLabel VARCHAR(120) NOT NULL,
  validUntil CHAR(10) NOT NULL, periodStart CHAR(10) NULL, periodEnd CHAR(10) NULL,
  enteredBy VARCHAR(320) NULL,
  candidateNoticeStage VARCHAR(16) NULL, candidateNoticeAt TIMESTAMP NULL,
  teamNoticeStage VARCHAR(16) NULL, teamNoticeAt TIMESTAMP NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_bsv_requirement (caseId, requirementId),
  KEY idx_bsv_valid_until (validUntil)
)`;

let ensured = false;
export async function ensureBankStatementValidityTable(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(BANK_STATEMENT_VALIDITY_DDL));
  ensured = true;
}
export const resetBankStatementValidityGuardForTests = () => { ensured = false; };

const rowsOf = (result: unknown): Array<Record<string, unknown>> => {
  const first = Array.isArray(result) ? result[0] : result;
  return Array.isArray(first) ? (first as Array<Record<string, unknown>>) : [];
};
const str = (value: unknown): string | null => (value === null || value === undefined || value === "" ? null : String(value));

export type BankValidityRow = {
  id: number; caseId: number; requirementId: number; candidateId: number | null; caseNumber: string | null; candidateName: string | null;
  documentLabel: string; validUntil: string; periodStart: string | null; periodEnd: string | null; enteredBy: string | null; updatedAt: string | null;
  candidateNoticeStage: string | null; teamNoticeStage: string | null;
};

const mapRow = (row: Record<string, unknown>): BankValidityRow => ({
  id: Number(row.id), caseId: Number(row.caseId), requirementId: Number(row.requirementId), candidateId: row.candidateId === null || row.candidateId === undefined ? null : Number(row.candidateId),
  caseNumber: str(row.caseNumber), candidateName: str(row.candidateName), documentLabel: String(row.documentLabel ?? ""), validUntil: String(row.validUntil ?? ""),
  periodStart: str(row.periodStart), periodEnd: str(row.periodEnd), enteredBy: str(row.enteredBy), updatedAt: row.updatedAt ? new Date(row.updatedAt as string).toISOString() : null,
  candidateNoticeStage: str(row.candidateNoticeStage), teamNoticeStage: str(row.teamNoticeStage),
});

export async function saveBankValidity(db: Db, input: { caseId: number; requirementId: number; candidateId: number | null; caseNumber: string | null; candidateName: string | null; documentLabel: string; validUntil: string; periodStart: string | null; periodEnd: string | null; enteredBy: string | null }): Promise<void> {
  await ensureBankStatementValidityTable(db);
  // Les remises à zéro des alertes sont écrites AVANT validUntil : MySQL évalue les affectations dans l'ordre.
  await db.execute(sql`INSERT INTO bank_statement_validity (caseId, requirementId, candidateId, caseNumber, candidateName, documentLabel, validUntil, periodStart, periodEnd, enteredBy)
    VALUES (${input.caseId}, ${input.requirementId}, ${input.candidateId}, ${input.caseNumber?.slice(0, 64) ?? null}, ${input.candidateName?.slice(0, 255) ?? null}, ${input.documentLabel.slice(0, 120)}, ${input.validUntil}, ${input.periodStart}, ${input.periodEnd}, ${input.enteredBy?.slice(0, 320) ?? null})
    ON DUPLICATE KEY UPDATE
      candidateNoticeStage = IF(validUntil = VALUES(validUntil), candidateNoticeStage, NULL),
      candidateNoticeAt = IF(validUntil = VALUES(validUntil), candidateNoticeAt, NULL),
      teamNoticeStage = IF(validUntil = VALUES(validUntil), teamNoticeStage, NULL),
      teamNoticeAt = IF(validUntil = VALUES(validUntil), teamNoticeAt, NULL),
      validUntil = VALUES(validUntil), periodStart = VALUES(periodStart), periodEnd = VALUES(periodEnd),
      candidateId = VALUES(candidateId), caseNumber = VALUES(caseNumber), candidateName = VALUES(candidateName), documentLabel = VALUES(documentLabel), enteredBy = VALUES(enteredBy)`);
}

export async function deleteBankValidity(db: Db, caseId: number, requirementId: number): Promise<void> {
  await ensureBankStatementValidityTable(db);
  await db.execute(sql`DELETE FROM bank_statement_validity WHERE caseId = ${caseId} AND requirementId = ${requirementId}`);
}

/** Dates d'un dossier (badge sur chaque ligne de la checklist). Jamais bloquant : sans table, aucune date. */
export async function listBankValidityForCase(db: Db, caseId: number): Promise<BankValidityRow[]> {
  try {
    await ensureBankStatementValidityTable(db);
    return rowsOf(await db.execute(sql`SELECT * FROM bank_statement_validity WHERE caseId = ${caseId}`)).map(mapRow);
  } catch {
    return [];
  }
}

/**
 * Lignes à surveiller : date au plus tard dans `untilIso`, pièce toujours validée dans la checklist (une pièce rouverte ou
 * à corriger ne déclenche plus rien), dossier non clôturé. Triées par date.
 */
export async function loadBankValidityDue(db: Db, untilIso: string, limit = 500): Promise<BankValidityRow[]> {
  await ensureBankStatementValidityTable(db);
  const rows = rowsOf(await db.execute(sql`SELECT v.* FROM bank_statement_validity v
    INNER JOIN document_requirements r ON r.id = v.requirementId AND r.caseId = v.caseId
    INNER JOIN cases c ON c.id = v.caseId
    WHERE v.validUntil <= ${untilIso} AND r.status = 'approved' AND c.closedAt IS NULL
    ORDER BY v.validUntil ASC LIMIT ${limit}`));
  return rows.map(mapRow);
}

export async function markBankNotice(db: Db, id: number, who: "candidate" | "team", stage: string, at: Date): Promise<void> {
  if (who === "candidate") await db.execute(sql`UPDATE bank_statement_validity SET candidateNoticeStage = ${stage}, candidateNoticeAt = ${at} WHERE id = ${id}`);
  else await db.execute(sql`UPDATE bank_statement_validity SET teamNoticeStage = ${stage}, teamNoticeAt = ${at} WHERE id = ${id}`);
}

/**
 * Relevés bancaires VALIDÉS dans une checklist mais sans date saisie (validation groupée, ou avant cette fonctionnalité) :
 * signalés dans le rapport hebdomadaire pour que l'équipe complète la date. Lecture seule, au mieux.
 */
export async function loadApprovedBankRequirementsWithoutDate(db: Db, isBankLabel: (label: string) => boolean, limit = 2000): Promise<Array<{ caseId: number; requirementId: number; documentType: string; caseNumber: string | null }>> {
  try {
    await ensureBankStatementValidityTable(db);
    const rows = rowsOf(await db.execute(sql`SELECT r.id AS requirementId, r.caseId AS caseId, r.documentType AS documentType, c.caseNumber AS caseNumber
      FROM document_requirements r
      INNER JOIN cases c ON c.id = r.caseId
      LEFT JOIN bank_statement_validity v ON v.requirementId = r.id AND v.caseId = r.caseId
      WHERE r.status = 'approved' AND v.id IS NULL AND c.closedAt IS NULL
      LIMIT ${limit}`));
    return rows
      .map((row) => ({ caseId: Number(row.caseId), requirementId: Number(row.requirementId), documentType: String(row.documentType ?? ""), caseNumber: str(row.caseNumber) }))
      .filter((row) => isBankLabel(row.documentType));
  } catch {
    return [];
  }
}
