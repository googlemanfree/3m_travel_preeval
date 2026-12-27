/** Envois « dossier en traitement » du candidat. Table additive créée au premier usage : aucune migration manuelle. */
import { sql } from "drizzle-orm";
import type { getDb } from "../db";
import type { ProcessingStatus } from "../../shared/dossierProcessing";
import { rowsOf } from "./partnerConventionStore";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const DOSSIER_PROCESSING_DDL = `CREATE TABLE IF NOT EXISTS dossier_processing_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  candidateId INT NOT NULL,
  openKey INT NULL,
  dossierLabel VARCHAR(255) NOT NULL,
  receivedCount INT NOT NULL DEFAULT 0,
  totalCount INT NOT NULL DEFAULT 0,
  missingJson TEXT NULL,
  message TEXT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'submitted',
  teamNote TEXT NULL,
  assignedTo VARCHAR(320) NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_dpr_open (openKey),
  KEY idx_dpr_candidate (candidateId, createdAt),
  KEY idx_dpr_status (status, createdAt)
)`;

let ensured = false;
async function ensureTable(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(DOSSIER_PROCESSING_DDL));
  ensured = true;
}

export type ProcessingRow = {
  id: number; candidateId: number; dossierLabel: string; receivedCount: number; totalCount: number; missing: string[]; message: string | null;
  status: ProcessingStatus; teamNote: string | null; assignedTo: string | null; createdAt: Date; updatedAt: Date;
};
const str = (value: unknown): string | null => (value === null || value === undefined || value === "" ? null : String(value));
const list = (value: unknown): string[] => { try { const parsed = JSON.parse(String(value ?? "[]")); return Array.isArray(parsed) ? parsed.map(String) : []; } catch { return []; } };
const affected = (result: unknown) => Number(((Array.isArray(result) ? result[0] : result) as { affectedRows?: number } | undefined)?.affectedRows ?? 0);
const mapRow = (row: Record<string, unknown>): ProcessingRow => ({
  id: Number(row.id), candidateId: Number(row.candidateId), dossierLabel: String(row.dossierLabel ?? ""), receivedCount: Number(row.receivedCount ?? 0), totalCount: Number(row.totalCount ?? 0), missing: list(row.missingJson),
  message: str(row.message), status: String(row.status) as ProcessingStatus, teamNote: str(row.teamNote), assignedTo: str(row.assignedTo), createdAt: new Date(row.createdAt as string), updatedAt: new Date(row.updatedAt as string),
});

/** `openKey` (identifiant du candidat tant que l'envoi est ouvert) garantit un seul envoi ouvert, même sur un double clic. */
export async function insertProcessingRequest(db: Db, input: { candidateId: number; dossierLabel: string; receivedCount: number; totalCount: number; missing: string[]; message: string | null }): Promise<boolean> {
  await ensureTable(db);
  return affected(await db.execute(sql`INSERT IGNORE INTO dossier_processing_requests (candidateId, openKey, dossierLabel, receivedCount, totalCount, missingJson, message)
    VALUES (${input.candidateId}, ${input.candidateId}, ${input.dossierLabel}, ${input.receivedCount}, ${input.totalCount}, ${JSON.stringify(input.missing)}, ${input.message})`)) > 0;
}
export async function latestProcessingRequest(db: Db, candidateId: number): Promise<ProcessingRow | null> {
  await ensureTable(db);
  const [row] = rowsOf(await db.execute(sql`SELECT * FROM dossier_processing_requests WHERE candidateId = ${candidateId} ORDER BY id DESC LIMIT 1`));
  return row ? mapRow(row) : null;
}
export async function loadProcessingRequest(db: Db, id: number): Promise<ProcessingRow | null> {
  await ensureTable(db);
  const [row] = rowsOf(await db.execute(sql`SELECT * FROM dossier_processing_requests WHERE id = ${id} LIMIT 1`));
  return row ? mapRow(row) : null;
}
/** File de l'équipe : tout ce qui est ouvert, puis les contrôles terminés des 14 derniers jours. */
export async function listProcessingRequests(db: Db): Promise<Array<ProcessingRow & { fullName: string; email: string }>> {
  await ensureTable(db);
  return rowsOf(await db.execute(sql`SELECT r.*, c.fullName, c.email FROM dossier_processing_requests r JOIN candidates c ON c.id = r.candidateId
    WHERE c.deletedAt IS NULL AND (r.status <> 'completed' OR r.updatedAt >= ${new Date(Date.now() - 14 * 86_400_000)}) ORDER BY FIELD(r.status, 'submitted', 'in_review', 'needs_info', 'completed'), r.createdAt LIMIT 300`))
    .map((row) => ({ ...mapRow(row), fullName: String(row.fullName ?? ""), email: String(row.email ?? "") }));
}
export async function updateProcessingIfStatus(db: Db, row: Pick<ProcessingRow, "id" | "candidateId">, expected: ProcessingStatus, values: { status: ProcessingStatus; teamNote?: string | null; message?: string; assignedTo?: string }): Promise<boolean> {
  return affected(await db.execute(sql`UPDATE dossier_processing_requests SET status = ${values.status}, openKey = ${values.status === "completed" ? null : row.candidateId}, updatedAt = ${new Date()},
    teamNote = ${values.teamNote === undefined ? sql`teamNote` : values.teamNote}, message = ${values.message === undefined ? sql`message` : values.message}, assignedTo = ${values.assignedTo === undefined ? sql`assignedTo` : values.assignedTo}
    WHERE id = ${row.id} AND status = ${expected}`)) > 0;
}
/** Suppression définitive d'un compte (server/services/purgeCandidateAccount.ts). */
export async function deleteProcessingRequests(db: Db, candidateId: number): Promise<void> {
  await db.execute(sql`DELETE FROM dossier_processing_requests WHERE candidateId = ${candidateId}`);
}
