import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { agencyDossiers, applications, candidateMessages } from "../../drizzle/schema";
import { inheritedDossierRef, normalizeDossierRef } from "../../shared/messageDossierThreads";
import type { getDb } from "../db";
import { agencyEmailMatches } from "./agencyDossierEmail";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/**
 * Dossier concerné par un message de la messagerie candidat. Table additive créée au premier usage (aucune migration
 * manuelle, `candidate_messages` n'est pas modifiée) : une ligne par message rattaché à un dossier.
 */
const DDL = `CREATE TABLE IF NOT EXISTS candidate_message_dossiers (
  messageId INT NOT NULL PRIMARY KEY, candidateId INT NOT NULL, dossierRef VARCHAR(64) NOT NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY idx_cmd_candidate (candidateId)
)`;

let ensured = false;
export async function ensureCandidateMessageDossierTable(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(DDL));
  ensured = true;
}
export const resetCandidateMessageDossierGuardForTests = () => { ensured = false; };

const rowsOf = (result: unknown): Array<Record<string, unknown>> => {
  const first = Array.isArray(result) ? result[0] : result;
  return Array.isArray(first) ? (first as Array<Record<string, unknown>>) : [];
};

export type CandidateMessageDossier = { ref: string; destination: string | null; visaType: string | null };

/** Dossiers du candidat (non supprimés) : dossiers en ligne (son compte) et dossiers ouverts en agence (son e-mail). */
export async function candidateMessageDossierOptions(db: Db, candidate: { id: number; email: string }): Promise<CandidateMessageDossier[]> {
  const online = await db.select({ ref: applications.dossierNumber, destination: applications.destination, visaType: applications.visaType }).from(applications).where(and(eq(applications.candidateId, candidate.id), isNull(applications.deletedAt))).orderBy(desc(applications.createdAt)).limit(30);
  const agency = await db.select({ id: agencyDossiers.id, destination: agencyDossiers.destination, visaType: agencyDossiers.visaType }).from(agencyDossiers).where(and(agencyEmailMatches(candidate.email), isNull(agencyDossiers.deletedAt))).orderBy(desc(agencyDossiers.createdAt)).limit(30);
  const seen = new Set<string>();
  const result: CandidateMessageDossier[] = [];
  // Référence d'un dossier agence : même forme que dans l'espace client (3M-AGN-0042).
  const agencyRows = agency.map((row) => ({ ref: `3M-AGN-${row.id.toString().padStart(4, "0")}`, destination: row.destination, visaType: row.visaType }));
  for (const row of [...online, ...agencyRows]) {
    const ref = normalizeDossierRef(row.ref);
    if (!ref || seen.has(ref)) continue;
    seen.add(ref);
    result.push({ ref, destination: row.destination ?? null, visaType: row.visaType ?? null });
  }
  return result;
}

export async function tagCandidateMessage(db: Db, input: { messageId: number; candidateId: number; dossierRef: string }): Promise<void> {
  const ref = normalizeDossierRef(input.dossierRef);
  if (!ref || !(input.messageId > 0)) return;
  await ensureCandidateMessageDossierTable(db);
  await db.execute(sql`INSERT INTO candidate_message_dossiers (messageId, candidateId, dossierRef) VALUES (${input.messageId}, ${input.candidateId}, ${ref}) ON DUPLICATE KEY UPDATE dossierRef = VALUES(dossierRef)`);
}

/** messageId → dossier, pour un candidat. Jamais bloquant : sans table, aucun message n'est rattaché. */
export async function loadCandidateMessageDossiers(db: Db, candidateId: number): Promise<Map<number, string>> {
  try {
    await ensureCandidateMessageDossierTable(db);
    const rows = rowsOf(await db.execute(sql`SELECT messageId, dossierRef FROM candidate_message_dossiers WHERE candidateId = ${candidateId}`));
    return new Map(rows.map((row) => [Number(row.messageId), String(row.dossierRef)]));
  } catch {
    return new Map();
  }
}

/**
 * Réponse de l'équipe : reprend le dossier du dernier message du candidat (aucun écran d'administration à changer).
 * Au mieux : un échec n'empêche jamais l'envoi de la réponse.
 */
export async function inheritDossierForAdvisorReply(db: Db, input: { candidateId: number; messageId: number | null | undefined }): Promise<string | null> {
  const messageId = Number(input.messageId || 0);
  if (!(messageId > 0)) return null;
  try {
    const previous = await db
      .select({ id: candidateMessages.id, senderRole: candidateMessages.senderRole })
      .from(candidateMessages)
      .where(and(eq(candidateMessages.candidateId, input.candidateId), lt(candidateMessages.id, messageId)))
      .orderBy(desc(candidateMessages.id))
      .limit(30);
    if (previous.length === 0) return null;
    const tags = await loadCandidateMessageDossiers(db, input.candidateId);
    const ref = inheritedDossierRef(previous.reverse().map((message) => ({ ...message, dossierRef: tags.get(message.id) ?? null })));
    if (ref) await tagCandidateMessage(db, { messageId, candidateId: input.candidateId, dossierRef: ref });
    return ref;
  } catch (error) {
    console.warn("[CandidateMessageDossiers] inherit skipped", { candidateId: input.candidateId, error });
    return null;
  }
}

