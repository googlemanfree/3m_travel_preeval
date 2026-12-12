/**
 * Conversions par pays : compteur de visites des fiches pays (table additive country_page_visits, créée au premier usage)
 * et chargement des évaluations et dossiers de la période (lecture seule des tables existantes, aucun nom renvoyé).
 * Le calcul est dans shared/countryConversions.ts.
 */
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { agencyDossiers, applications, evaluations } from "../../drizzle/schema";
import { isTestRecord } from "../../shared/candidateListMeta";
import { buildCountryConversions } from "../../shared/countryConversions";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const COUNTRY_VISITS_DDL = `CREATE TABLE IF NOT EXISTS country_page_visits (
  day CHAR(10) NOT NULL,
  countryKey VARCHAR(80) NOT NULL,
  countryLabel VARCHAR(80) NOT NULL,
  visits INT NOT NULL DEFAULT 0,
  PRIMARY KEY (day, countryKey)
)`;
/** Au plus autant de pays différents par jour : un envoi forgé ne peut pas remplir la table. */
export const MAX_COUNTRIES_PER_DAY = 300;

let ensured = false;
export async function ensureCountryVisitsTable(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(COUNTRY_VISITS_DDL));
  ensured = true;
}
export const resetCountryVisitsGuardForTests = () => { ensured = false; };

const rowsOf = (result: unknown): Array<Record<string, unknown>> => {
  const first = Array.isArray(result) ? result[0] : result;
  return Array.isArray(first) ? (first as Array<Record<string, unknown>>) : [];
};

/** Jour au Cameroun (UTC+1) : AAAA-MM-JJ. */
export const visitDay = (now: Date): string => new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);

export async function recordCountryVisit(db: Db, country: { key: string; label: string }, now = new Date()): Promise<boolean> {
  await ensureCountryVisitsTable(db);
  const day = visitDay(now);
  const existing = rowsOf(await db.execute(sql`SELECT visits FROM country_page_visits WHERE day = ${day} AND countryKey = ${country.key} LIMIT 1`));
  if (!existing.length) {
    const distinct = rowsOf(await db.execute(sql`SELECT COUNT(*) AS n FROM country_page_visits WHERE day = ${day}`));
    if ((Number(distinct[0]?.n ?? 0) || 0) >= MAX_COUNTRIES_PER_DAY) return false;
  }
  await db.execute(sql`INSERT INTO country_page_visits (day, countryKey, countryLabel, visits) VALUES (${day}, ${country.key.slice(0, 80)}, ${country.label.slice(0, 80)}, 1) ON DUPLICATE KEY UPDATE visits = visits + 1`);
  return true;
}

export async function loadCountryConversions(db: Db, days: number, now = new Date()) {
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  let visits: Array<{ country: string; count: number }> = [];
  let visitsAvailable = true;
  try {
    await ensureCountryVisitsTable(db);
    visits = rowsOf(await db.execute(sql`SELECT countryLabel AS label, SUM(visits) AS n FROM country_page_visits WHERE day >= ${visitDay(since)} GROUP BY countryKey, countryLabel`))
      .map((row) => ({ country: String(row.label ?? ""), count: Number(row.n ?? 0) || 0 }));
  } catch (error) {
    visitsAvailable = false;
    console.warn("[conversions] visites indisponibles :", error instanceof Error ? error.message : error);
  }
  const [evaluationRows, onlineRows, agencyRows] = await Promise.all([
    db.select({ country: evaluations.destinationCountry, category: evaluations.destinationCategory, email: evaluations.email, fullName: evaluations.fullName }).from(evaluations).where(gte(evaluations.createdAt, since)).limit(20000),
    db.select({ country: applications.destination, email: applications.email, fullName: applications.fullName }).from(applications).where(and(gte(applications.createdAt, since), eq(applications.paymentStatus, "SUCCESS"), isNull(applications.deletedAt))).limit(20000),
    db.select({ country: agencyDossiers.destination, email: agencyDossiers.email, fullName: agencyDossiers.fullName }).from(agencyDossiers).where(and(gte(agencyDossiers.createdAt, since), isNull(agencyDossiers.deletedAt))).limit(20000),
  ]);
  const real = <T extends { email: string | null; fullName: string | null }>(rows: T[]) => rows.filter((row) => !isTestRecord(row));
  const result = buildCountryConversions({
    visits,
    // Pays libre de l'évaluation ; à défaut, la catégorie « canada » suffit à nommer le pays.
    evaluations: real(evaluationRows).map((row) => ({ country: row.country?.trim() || (row.category === "canada" ? "Canada" : null) })),
    dossiers: [...real(onlineRows), ...real(agencyRows)].map((row) => ({ country: row.country ?? null })),
  });
  return { ...result, days, visitsAvailable, since: since.toISOString() };
}
