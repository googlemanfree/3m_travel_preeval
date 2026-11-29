/**
 * Instance de TEST (Railway, base à elle) : au démarrage, applique les migrations et prépare un compte administrateur de test.
 * Actif seulement avec RUN_MIGRATIONS=1 : sur la production (Manus) la variable est absente et rien n'est touché.
 * Les migrations sont rejouables sans danger (Drizzle ne rejoue pas celles déjà appliquées).
 */

import path from "node:path";
import { sql } from "drizzle-orm";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export const TEST_ADMIN_EMAIL = "admin-test@instance-de-test.invalid";
export const MIN_TEST_TOKEN_LENGTH = 40;

export const testInstanceEnabled = (value: string | undefined = process.env.RUN_MIGRATIONS) => value === "1";

export async function bootstrapTestInstance(db: Db, env: NodeJS.ProcessEnv = process.env): Promise<{ migrated: boolean; adminReady: boolean }> {
  if (!testInstanceEnabled(env.RUN_MIGRATIONS)) return { migrated: false, adminReady: false };
  const { migrate } = await import("drizzle-orm/mysql2/migrator");
  console.log("[instance-de-test] application des migrations…");
  await migrate(db as never, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  console.log("[instance-de-test] migrations appliquées.");

  const token = env.TEST_ADMIN_SESSION_TOKEN;
  if (!token) return { migrated: true, adminReady: false };
  if (token.length < MIN_TEST_TOKEN_LENGTH) {
    console.error(`[instance-de-test] TEST_ADMIN_SESSION_TOKEN trop court (${MIN_TEST_TOKEN_LENGTH} caractères minimum) : compte de test non créé.`);
    return { migrated: true, adminReady: false };
  }
  // La connexion normale passe par un code envoyé par e-mail, impossible sans serveur d'envoi : le jeton ouvre directement la session de test.
  await db.execute(sql`INSERT INTO admin_accounts (email, adminType, role, fullName, status, requiresPasswordChange, sessionToken, sessionExpiresAt, lastActivityAt)
    VALUES (${TEST_ADMIN_EMAIL}, 'evaluation', 'admin', 'Administrateur de test', 'active', 0, ${token}, DATE_ADD(NOW(), INTERVAL 7 DAY), NOW())
    ON DUPLICATE KEY UPDATE sessionToken = VALUES(sessionToken), sessionExpiresAt = VALUES(sessionExpiresAt), status = 'active', requiresPasswordChange = 0`);
  console.log("[instance-de-test] compte administrateur de test prêt (session valable 7 jours).");
  return { migrated: true, adminReady: true };
}
