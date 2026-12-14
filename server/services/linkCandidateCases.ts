import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { agencyDossiers, applications } from "../../drizzle/schema";
import { cases } from "../../drizzle/caseTrackingSchema";
import { agencyEmailMatches } from "./agencyDossierEmail";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/**
 * Rattache au compte les dossiers opérationnels (360) restés sans propriétaire.
 *
 * Un dossier 360 reçoit son `candidateId` à sa création. Quand le compte client est créé APRÈS l'ouverture du
 * dossier par l'équipe (import en agence, puis inscription du client), ou quand l'e-mail du dossier agence diffère
 * en casse de celui du compte, le dossier reste sans propriétaire : le client ne voit alors ni la checklist, ni les
 * pièces publiées, ni l'historique d'étapes. Le rattachement ne touche que les dossiers SANS propriétaire et
 * reliés au compte par un dossier agence (même e-mail) ou une candidature en ligne du compte : jamais le dossier
 * d'un autre compte.
 */
export async function linkOrphanCasesToCandidate(db: Db, candidate: { id: number; email: string }): Promise<number> {
  const [agencyRows, appRows] = await Promise.all([
    db.select({ id: agencyDossiers.id }).from(agencyDossiers).where(and(agencyEmailMatches(candidate.email), isNull(agencyDossiers.deletedAt))).limit(50),
    db.select({ id: applications.id }).from(applications).where(eq(applications.candidateId, candidate.id)).limit(50),
  ]);
  const agencyIds = agencyRows.map((row) => row.id);
  const appIds = appRows.map((row) => row.id);
  if (!agencyIds.length && !appIds.length) return 0;
  const owners = [
    agencyIds.length ? inArray(cases.legacyAgencyDossierId, agencyIds) : undefined,
    appIds.length ? inArray(cases.legacyApplicationId, appIds) : undefined,
  ].filter(Boolean) as any[];
  const result = await db
    .update(cases)
    .set({ candidateId: candidate.id })
    .where(and(isNull(cases.candidateId), owners.length === 1 ? owners[0] : or(...owners)));
  return Number((result as any)?.[0]?.affectedRows ?? 0);
}
