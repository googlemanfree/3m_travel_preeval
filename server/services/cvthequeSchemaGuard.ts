import { sql } from "drizzle-orm";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/**
 * Colonne `cvtheque_profiles.contract_types` (migration 0100) : les requêtes de la CVthèque et du recrutement lisent la
 * ligne complète, donc une base où la colonne manque répondrait en erreur. Ce garde la vérifie une fois par processus et
 * l'ajoute si besoin (ajout additif, nullable). Il n'empêche jamais la requête d'origine : en cas d'échec (droits, table
 * absente avant 0082, course entre deux processus), l'erreur est journalisée et la suite suit son cours.
 */
const DUPLICATE_COLUMN_ERRNO = 1060;
let ensured = false;

function rowsOf(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result)) return (Array.isArray(result[0]) ? result[0] : result) as Array<Record<string, unknown>>;
  const rows = (result as { rows?: unknown } | null)?.rows;
  return Array.isArray(rows) ? rows as Array<Record<string, unknown>> : [];
}

export async function ensureCvthequeContractTypesColumn(db: Db): Promise<void> {
  if (ensured) return;
  try {
    const result = await db.execute(sql.raw(
      "SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cvtheque_profiles' AND COLUMN_NAME = 'contract_types'",
    ));
    if (Number(rowsOf(result)[0]?.n ?? 0) === 0) {
      await db.execute(sql.raw("ALTER TABLE cvtheque_profiles ADD COLUMN contract_types TEXT NULL"));
      console.warn("[cvtheque] colonne cvtheque_profiles.contract_types absente : ajoutée automatiquement (migration 0100).");
    }
    ensured = true;
  } catch (error) {
    const errno = (error as { errno?: number; cause?: { errno?: number } })?.errno ?? (error as { cause?: { errno?: number } })?.cause?.errno;
    if (errno === DUPLICATE_COLUMN_ERRNO) { ensured = true; return; }
    console.error("[cvtheque] impossible de vérifier ou d'ajouter cvtheque_profiles.contract_types :", error);
  }
}

/** Réservé aux tests. */
export const resetCvthequeSchemaGuardForTests = () => { ensured = false; };
