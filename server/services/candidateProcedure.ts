import { and, desc, inArray, isNull, sql } from "drizzle-orm";
import { agencyDossiers, applications } from "../../drizzle/schema";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type CandidateProcedure = { destination: string | null; visaType: string | null; label: string };

const labelOf = (destination: string | null, visaType: string | null) => [destination, visaType].filter(Boolean).join(" · ");

/**
 * Procédure (pays + type de visa) de chaque compte : celle de sa demande en ligne la plus récente, à défaut celle de son dossier agence
 * (retrouvé par e-mail). Une requête par source pour toute la liste.
 */
export async function loadCandidateProcedures(db: Db, people: Array<{ id: number; email: string }>): Promise<Map<number, CandidateProcedure>> {
  const result = new Map<number, CandidateProcedure>();
  if (people.length === 0) return result;
  const ids = people.map((person) => person.id);
  const online = await db
    .select({ candidateId: applications.candidateId, destination: applications.destination, visaType: applications.visaType })
    .from(applications)
    .where(and(inArray(applications.candidateId, ids), isNull(applications.deletedAt)))
    .orderBy(desc(applications.id))
    .limit(5000);
  for (const row of online) {
    if (row.candidateId && !result.has(row.candidateId)) result.set(row.candidateId, { destination: row.destination ?? null, visaType: row.visaType ?? null, label: labelOf(row.destination ?? null, row.visaType ?? null) });
  }
  const missing = people.filter((person) => !result.has(person.id));
  if (missing.length > 0) {
    const emails = missing.map((person) => person.email.trim().toLowerCase());
    const agency = await db
      .select({ email: agencyDossiers.email, destination: agencyDossiers.destination, visaType: agencyDossiers.visaType })
      .from(agencyDossiers)
      .where(and(inArray(sql`LOWER(${agencyDossiers.email})`, emails), isNull(agencyDossiers.deletedAt)))
      .orderBy(desc(agencyDossiers.id))
      .limit(5000);
    const byEmail = new Map<string, CandidateProcedure>();
    for (const row of agency) {
      const key = row.email.trim().toLowerCase();
      if (!byEmail.has(key)) byEmail.set(key, { destination: row.destination ?? null, visaType: row.visaType ?? null, label: labelOf(row.destination ?? null, row.visaType ?? null) });
    }
    for (const person of missing) {
      const found = byEmail.get(person.email.trim().toLowerCase());
      if (found) result.set(person.id, found);
    }
  }
  return result;
}
