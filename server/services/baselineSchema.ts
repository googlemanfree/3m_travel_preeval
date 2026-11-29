/**
 * Schéma de référence (drizzle/baseline/0000_baseline.sql, généré depuis drizzle/schema.ts) : permet de construire une base VIDE
 * sans rejouer la chaîne de migrations (qui ne se rejoue pas : 0024 et 0025 créent toutes deux « evisas »).
 * Chaque instruction est exécutée séparément : un échec n'arrête pas les autres et est rapporté avec son message MySQL.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export const BASELINE_FILE = path.resolve(process.cwd(), "drizzle", "baseline", "0000_baseline.sql");

export const splitStatements = (content: string): string[] => content.split("--> statement-breakpoint").map((part) => part.trim()).filter(Boolean);

/** Nombre de tables de la base courante (0 = base vide). */
export async function countTables(db: Db): Promise<number> {
  const [rows] = (await db.execute(sql`SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE()`)) as unknown as [Array<{ n: number | string }>];
  return Number(rows?.[0]?.n ?? 0);
}

export type BaselineFailure = { statement: string; message: string };
export type BaselineResult = { total: number; applied: number; failures: BaselineFailure[] };

const shortStatement = (statement: string) => statement.replace(/\s+/g, " ").slice(0, 90);
const mysqlMessage = (error: unknown): string => {
  const cause = (error as { cause?: { message?: string; sqlMessage?: string } })?.cause;
  return String(cause?.sqlMessage ?? cause?.message ?? (error as Error)?.message ?? error).replace(/\s+/g, " ").slice(0, 200);
};

export async function applyBaselineSchema(db: Db, content: string = readFileSync(BASELINE_FILE, "utf8")): Promise<BaselineResult> {
  const statements = splitStatements(content);
  const failures: BaselineFailure[] = [];
  let applied = 0;
  await db.execute(sql`SET FOREIGN_KEY_CHECKS = 0`);
  try {
    for (const statement of statements) {
      try {
        await db.execute(sql.raw(statement));
        applied += 1;
      } catch (error) {
        failures.push({ statement: shortStatement(statement), message: mysqlMessage(error) });
      }
    }
  } finally {
    await db.execute(sql`SET FOREIGN_KEY_CHECKS = 1`);
  }
  return { total: statements.length, applied, failures };
}
