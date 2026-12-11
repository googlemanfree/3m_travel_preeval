import { sql } from "drizzle-orm";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/**
 * Familles « employer_message » et « university_message » des modèles de messages (migration 0102).
 * La colonne `scope` est une énumération MySQL : tant qu'elle ne connaît pas ces valeurs, l'enregistrement d'un modèle employeur ou
 * université échouerait. Ce garde vérifie la colonne une fois par processus et l'élargit si besoin (ajout de valeurs à la fin de
 * l'énumération : aucune donnée existante n'est modifiée). Il ne bloque jamais la requête d'origine : en cas d'échec (droits, table
 * absente), l'erreur est journalisée et la suite continue.
 */
const SCOPE_ENUM = "enum('candidate_message','evaluation_message','general','employer_message','university_message')";
const TABLES = [
  { table: "admin_text_templates", ddl: `ALTER TABLE admin_text_templates MODIFY COLUMN scope ${SCOPE_ENUM} NOT NULL DEFAULT 'general'` },
  { table: "admin_text_template_audit_events", ddl: `ALTER TABLE admin_text_template_audit_events MODIFY COLUMN scope ${SCOPE_ENUM} NOT NULL` },
] as const;
let ensured = false;

function rowsOf(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result)) return (Array.isArray(result[0]) ? result[0] : result) as Array<Record<string, unknown>>;
  const rows = (result as { rows?: unknown } | null)?.rows;
  return Array.isArray(rows) ? rows as Array<Record<string, unknown>> : [];
}

export async function ensureTemplateScopes(db: Db): Promise<void> {
  if (ensured) return;
  try {
    for (const { table, ddl } of TABLES) {
      const result = await db.execute(sql.raw(`SELECT COLUMN_TYPE AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${table}' AND COLUMN_NAME = 'scope'`));
      const type = String(rowsOf(result)[0]?.t ?? "");
      if (type && !type.includes("university_message")) {
        await db.execute(sql.raw(ddl));
        console.warn(`[modèles] colonne ${table}.scope élargie automatiquement (migration 0102 : employeurs et universités).`);
      }
    }
    ensured = true;
  } catch (error) {
    console.error("[modèles] impossible de vérifier ou d'élargir la colonne scope des modèles :", error);
  }
}

/** Réservé aux tests. */
export const resetTemplateScopeGuardForTests = () => { ensured = false; };
