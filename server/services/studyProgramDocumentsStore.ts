import { desc, eq, inArray, sql } from "drizzle-orm";
import { agencyDossierDocuments, agencyDossiers, candidateFiles, caseDocuments, clientDocuments } from "../../drizzle/schema";
import { studyProgramDocuments } from "../../drizzle/studyCatalogSchema";
import type { CoherenceDocument } from "../../shared/justificatifCoherence";
import { normalizeProgramDocuments, type ProgramDocumentItem } from "../../shared/studyProgramDocuments";
import { logger } from "../_core/logger";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Table additive créée au premier usage : la publication ne demande aucune migration manuelle (voir drizzle/0101). */
export const STUDY_PROGRAM_DOCUMENTS_DDL = `CREATE TABLE IF NOT EXISTS study_program_documents (
  program_id INT NOT NULL PRIMARY KEY, items TEXT NOT NULL, updated_by VARCHAR(320) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
)`;

let ensured = false;
export async function ensureStudyProgramDocumentsTable(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(STUDY_PROGRAM_DOCUMENTS_DDL));
  ensured = true;
}
export const resetStudyProgramDocumentsGuardForTests = () => { ensured = false; };

/**
 * Listes de pièces des programmes demandés. Lecture tolérante : si la table ne peut pas être créée ou lue, chaque
 * programme est rendu sans liste (la vitrine et la 360 s'affichent comme avant) et l'incident est journalisé.
 */
export async function loadProgramDocuments(db: Db, programIds: number[]): Promise<Map<number, ProgramDocumentItem[]>> {
  const result = new Map<number, ProgramDocumentItem[]>();
  const ids = Array.from(new Set(programIds.filter((id) => Number.isSafeInteger(id) && id > 0)));
  if (ids.length === 0) return result;
  try {
    await ensureStudyProgramDocumentsTable(db);
    const rows = await db.select().from(studyProgramDocuments).where(inArray(studyProgramDocuments.programId, ids));
    for (const row of rows) result.set(row.programId, normalizeProgramDocuments(row.items));
  } catch (error) {
    logger.warn("[studyProgramDocuments] lecture impossible", { error: error instanceof Error ? error.message : String(error) });
  }
  return result;
}

export async function saveProgramDocuments(db: Db, programId: number, items: ProgramDocumentItem[], updatedBy: string | null): Promise<void> {
  await ensureStudyProgramDocumentsTable(db);
  const payload = JSON.stringify(normalizeProgramDocuments(items));
  await db.insert(studyProgramDocuments).values({ programId, items: payload, updatedBy }).onDuplicateKeyUpdate({ set: { items: payload, updatedBy } });
}

export async function deleteProgramDocuments(db: Db, programId: number): Promise<void> {
  try {
    await ensureStudyProgramDocumentsTable(db);
    await db.delete(studyProgramDocuments).where(eq(studyProgramDocuments.programId, programId));
  } catch (error) {
    logger.warn("[studyProgramDocuments] suppression impossible", { programId, error: error instanceof Error ? error.message : String(error) });
  }
}

async function optional<T>(label: string, run: () => PromiseLike<T>, fallback: T): Promise<T> {
  try { return (await run()) ?? fallback; } catch (error) {
    logger.warn("[studyProgramDocuments] source de pièces indisponible", { source: label, error: error instanceof Error ? error.message : String(error) });
    return fallback;
  }
}

/**
 * Pièces déposées par une personne, toutes sources confondues (espace candidat, dossier 360, dossier agence, pièces
 * envoyées sans compte). Mêmes sources que le contrôle des justificatifs de la fiche synthèse. Lecture seule.
 */
export async function loadDepositedDocuments(db: Db, subject: { candidateId?: number | null; email?: string | null; evaluationIds?: number[] }): Promise<CoherenceDocument[]> {
  const email = String(subject.email ?? "").trim().toLowerCase();
  const candidateId = subject.candidateId && subject.candidateId > 0 ? subject.candidateId : null;
  const evaluationIds = (subject.evaluationIds ?? []).filter((id) => id > 0);
  const none = Promise.resolve([] as any[]);
  const [files, caseDocs, clientByEmail, clientByEvaluation, agencyDocs] = await Promise.all([
    candidateId ? optional("candidate_files", () => db.select({ type: candidateFiles.fileType, name: candidateFiles.fileName, status: candidateFiles.status }).from(candidateFiles).where(eq(candidateFiles.candidateId, candidateId)).orderBy(desc(candidateFiles.uploadedAt)).limit(200), [] as any[]) : none,
    candidateId ? optional("case_documents", () => db.select({ type: caseDocuments.documentType, name: caseDocuments.fileName, status: caseDocuments.reviewStatus }).from(caseDocuments).where(eq(caseDocuments.candidateId, candidateId)).limit(200), [] as any[]) : none,
    email ? optional("client_documents", () => db.select({ id: clientDocuments.id, type: clientDocuments.documentType, name: clientDocuments.documentName, status: clientDocuments.verificationStatus }).from(clientDocuments).where(sql`LOWER(${clientDocuments.candidateEmail}) = ${email}`).limit(200), [] as any[]) : none,
    evaluationIds.length ? optional("client_documents_evaluation", () => db.select({ id: clientDocuments.id, type: clientDocuments.documentType, name: clientDocuments.documentName, status: clientDocuments.verificationStatus }).from(clientDocuments).where(inArray(clientDocuments.evaluationId, evaluationIds)).limit(200), [] as any[]) : none,
    email ? optional("agency_dossier_documents", () => db.select({ type: agencyDossierDocuments.documentType, name: agencyDossierDocuments.documentName, status: agencyDossierDocuments.verificationStatus }).from(agencyDossierDocuments).innerJoin(agencyDossiers, eq(agencyDossierDocuments.dossierId, agencyDossiers.id)).where(sql`LOWER(${agencyDossiers.email}) = ${email}`).limit(200), [] as any[]) : none,
  ]);
  const clientSeen = new Set<number>();
  const client = [...(clientByEmail as any[]), ...(clientByEvaluation as any[])].filter((doc) => (clientSeen.has(doc.id) ? false : (clientSeen.add(doc.id), true)));
  return [...(files as any[]), ...(caseDocs as any[]), ...client, ...(agencyDocs as any[])].map((doc) => ({ type: doc.type, name: doc.name, status: doc.status }));
}
