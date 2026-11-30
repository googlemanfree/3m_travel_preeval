/**
 * Passeports dont la validité est insuffisante (expirés, ou valables moins de 6 mois après le voyage prévu / aujourd'hui).
 * Source unique pour la file d'alertes et pour « À faire aujourd'hui ». Lecture seule ; ne lit que les dates saisies par un agent.
 */
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { candidateFiles, candidates } from "../../drizzle/schema";
import { parsePassportIdentity, passportExpiryStatus } from "../../shared/passportIdentity";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type PassportAlert = { candidateId: number; fileId: number; fullName: string; phone: string | null; status: "expired" | "too_short"; daysLeft: number | null; expiryDate: string; message: string };

export async function loadPassportAlerts(db: Db, now = new Date()): Promise<PassportAlert[]> {
  const rows = await db
    .select({ id: candidateFiles.id, candidateId: candidateFiles.candidateId, extractedData: candidateFiles.extractedData })
    .from(candidateFiles)
    .where(and(eq(candidateFiles.fileType, "passeport"), inArray(candidateFiles.status, ["uploaded", "verified"])))
    .orderBy(desc(candidateFiles.uploadedAt))
    .limit(2000);
  const latestPerCandidate = new Map<number, (typeof rows)[number]>();
  for (const row of rows) if (!latestPerCandidate.has(row.candidateId)) latestPerCandidate.set(row.candidateId, row);

  const flagged: Array<Omit<PassportAlert, "fullName" | "phone">> = [];
  for (const row of Array.from(latestPerCandidate.values())) {
    const identity = parsePassportIdentity(row.extractedData);
    if (!identity) continue;
    const expiry = passportExpiryStatus(identity.expiryDate, now, identity.plannedTravelDate);
    if (expiry.status === "expired" || expiry.status === "too_short") {
      flagged.push({ candidateId: row.candidateId, fileId: row.id, status: expiry.status, daysLeft: expiry.daysLeft, expiryDate: identity.expiryDate, message: expiry.message });
    }
  }
  if (flagged.length === 0) return [];
  const people = await db
    .select({ id: candidates.id, fullName: candidates.fullName, phone: candidates.phone })
    .from(candidates)
    .where(and(inArray(candidates.id, flagged.map((item) => item.candidateId)), isNull(candidates.deletedAt)));
  const byId = new Map(people.map((person) => [person.id, person]));
  return flagged
    .filter((item) => byId.has(item.candidateId)) // compte supprimé : plus d'alerte
    .map((item) => ({ ...item, fullName: byId.get(item.candidateId)!.fullName, phone: byId.get(item.candidateId)!.phone ?? null }))
    .sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));
}
