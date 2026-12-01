import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { candidates, clientDocuments } from "../../drizzle/schema";
import { silentCandidates, type SilentCandidate } from "../../shared/documentSilence";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Candidats à l'étape « documents » sans dépôt de pièce depuis 7 jours. Lecture seule. */
export async function loadSilentDossiers(db: Db, now = new Date()): Promise<SilentCandidate[]> {
  const rows = await db.select({ id: candidates.id, fullName: candidates.fullName, phone: candidates.phone, email: candidates.email, destination: candidates.destination, createdAt: candidates.createdAt })
    .from(candidates).where(and(eq(candidates.dossierStatus, "documents"), isNull(candidates.deletedAt))).limit(2000);
  if (rows.length === 0) return [];
  const emails = Array.from(new Set(rows.map((row) => row.email.toLowerCase())));
  const last = new Map<string, Date>();
  for (let i = 0; i < emails.length; i += 500) {
    const chunk = emails.slice(i, i + 500);
    const uploads = await db.select({ email: sql<string>`LOWER(${clientDocuments.candidateEmail})`, at: sql<Date>`MAX(${clientDocuments.uploadedAt})` }).from(clientDocuments)
      .where(inArray(sql`LOWER(${clientDocuments.candidateEmail})`, chunk)).groupBy(sql`LOWER(${clientDocuments.candidateEmail})`);
    for (const upload of uploads) if (upload.at) last.set(upload.email, new Date(upload.at));
  }
  return silentCandidates(rows.map((row) => ({
    candidateId: row.id, fullName: row.fullName, phone: row.phone, email: row.email, destination: row.destination,
    createdAt: row.createdAt, lastUploadAt: last.get(row.email.toLowerCase()) ?? null,
  })), now);
}
