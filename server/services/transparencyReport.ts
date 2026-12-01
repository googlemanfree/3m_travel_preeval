import { and, eq, gte, isNull, lt } from "drizzle-orm";
import { agencyDossiers, candidates } from "../../drizzle/schema";
import { caseOutcomes } from "../../drizzle/remoteSupportSchema";
import { buildTransparencyReport, quarterRange, type Quarter, type RawDecision } from "../../shared/transparencyReport";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Chiffres agrégés du trimestre. Lecture seule : aucun nom ne sort de cette fonction. */
export async function loadTransparencyReport(db: Db, year: number, quarter: Quarter) {
  const range = quarterRange(year, quarter);
  const from = new Date(`${range.from}T00:00:00Z`);
  const to = new Date(`${range.to}T00:00:00Z`);

  const accounts = await db.select({ id: candidates.id }).from(candidates).where(and(gte(candidates.createdAt, from), lt(candidates.createdAt, to), isNull(candidates.deletedAt))).limit(100_000);
  const dossiers = await db.select({ id: agencyDossiers.id }).from(agencyDossiers).where(and(gte(agencyDossiers.createdAt, from), lt(agencyDossiers.createdAt, to), isNull(agencyDossiers.deletedAt))).limit(100_000);
  const outcomes = await db.select({ outcome: caseOutcomes.outcome, decidedOn: caseOutcomes.decidedOn, refusalReason: caseOutcomes.refusalReason, accountCreatedAt: candidates.createdAt })
    .from(caseOutcomes).leftJoin(candidates, eq(candidates.id, caseOutcomes.candidateId))
    .where(and(isNull(caseOutcomes.voidedAt), gte(caseOutcomes.decidedOn, range.from), lt(caseOutcomes.decidedOn, range.to))).limit(100_000);

  const decisions: RawDecision[] = outcomes.map((row) => {
    const decided = row.decidedOn ? new Date(`${row.decidedOn}T00:00:00Z`).getTime() : NaN;
    const created = row.accountCreatedAt ? new Date(row.accountCreatedAt).getTime() : NaN;
    const days = Number.isFinite(decided) && Number.isFinite(created) ? Math.round((decided - created) / 86_400_000) : null;
    return { outcome: row.outcome, delayDays: days, refusalReason: row.refusalReason };
  });
  return buildTransparencyReport({ accountsCreated: accounts.length, dossiersOpened: dossiers.length, decisions }, year, quarter);
}
