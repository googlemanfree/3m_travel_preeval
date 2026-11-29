/**
 * Instance de TEST (Railway, base à elle) : au démarrage, crée le schéma et prépare un compte administrateur de test.
 * Actif seulement avec RUN_MIGRATIONS=1 : sur la production (Manus) la variable est absente et rien n'est touché.
 *
 * Le schéma est créé depuis drizzle/schema.ts (drizzle-kit push), pas en rejouant les fichiers de migration : la chaîne de migrations
 * n'est pas rejouable depuis une base vide (0024 et 0025 créent toutes deux la table « evisas »), la base de production ayant été
 * construite autrement. Le schéma du code est celui que l'application attend.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { sql } from "drizzle-orm";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export const TEST_ADMIN_EMAIL = "admin-test@instance-de-test.invalid";
export const MIN_TEST_TOKEN_LENGTH = 40;

const run = promisify(execFile);

/** Crée (ou complète) les tables d'après le schéma du code. Sur une base de test, « --force » accepte toute modification. */
export async function pushSchema(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const tailOf = (text: string) => text.split("\n").filter(Boolean).slice(-6).join(" | ").replace(/mysql:\/\/[^\s|]+/g, "mysql://***").slice(0, 600);
  try {
    const { stdout, stderr } = await run("npx", ["drizzle-kit", "push", "--force"], { env: { ...env }, timeout: 300_000, maxBuffer: 20 * 1024 * 1024 });
    console.log(`[instance-de-test] schéma créé : ${tailOf(`${stdout}\n${stderr}`)}`);
  } catch (error) {
    const failure = error as { stdout?: string; stderr?: string; code?: unknown; signal?: unknown };
    // Le détail de l'échec (sortie de drizzle-kit, sans adresse de base) est ce qui permet de corriger : il doit être dans les journaux.
    console.error(`[instance-de-test] drizzle-kit push a échoué (code ${String(failure.code)}) : ${tailOf(`${failure.stdout ?? ""}\n${failure.stderr ?? ""}`)}`);
    throw error;
  }
}

/** Hôte de la base : un nom interne Railway (jamais une base externe comme celle de la production). */
export const isRailwayInternalDatabase = (url: string | undefined): boolean => {
  try { return new URL(String(url)).hostname.endsWith(".railway.internal"); } catch { return false; }
};

/**
 * Vide la base de TEST (à la demande, RESET_TEST_DB=1) : supprime toutes ses tables pour repartir d'un schéma propre.
 * Refusé hors réseau interne Railway, pour ne jamais toucher une base externe (production comprise).
 */
export async function resetTestDatabase(db: Db, env: NodeJS.ProcessEnv = process.env): Promise<number> {
  if (env.RESET_TEST_DB !== "1") return 0;
  if (!isRailwayInternalDatabase(env.DATABASE_URL)) {
    console.error("[instance-de-test] RESET_TEST_DB refusé : la base n'est pas sur le réseau interne Railway.");
    return 0;
  }
  const [rows] = (await db.execute(sql`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE()`)) as unknown as [Array<{ name: string }>];
  await db.execute(sql`SET FOREIGN_KEY_CHECKS = 0`);
  for (const row of rows) await db.execute(sql.raw(`DROP TABLE IF EXISTS \`${String(row.name).replace(/`/g, "")}\``));
  await db.execute(sql`SET FOREIGN_KEY_CHECKS = 1`);
  console.log(`[instance-de-test] base vidée : ${rows.length} table(s) supprimée(s).`);
  return rows.length;
}

export const testInstanceEnabled = (value: string | undefined = process.env.RUN_MIGRATIONS) => value === "1";

export async function bootstrapTestInstance(db: Db, env: NodeJS.ProcessEnv = process.env): Promise<{ migrated: boolean; adminReady: boolean }> {
  if (!testInstanceEnabled(env.RUN_MIGRATIONS)) return { migrated: false, adminReady: false };
  await resetTestDatabase(db, env);
  if (env.BOOTSTRAP_MODE === "baseline") {
    // Schéma de référence appliqué instruction par instruction : les échecs sont listés avec leur message MySQL.
    const { applyBaselineSchema, countTables } = await import("./baselineSchema");
    const existing = await countTables(db);
    if (existing > 0) {
      // Base déjà construite : on n'y touche pas (RESET_TEST_DB=1 pour repartir de zéro).
      console.log(`[instance-de-test] schéma déjà présent (${existing} table(s)) : rien à appliquer.`);
    } else {
      const result = await applyBaselineSchema(db);
      console.log(`[instance-de-test] schéma de référence : ${result.applied}/${result.total} instructions appliquées, ${result.failures.length} échec(s).`);
      for (const failure of result.failures.slice(0, 40)) console.error(`[instance-de-test] échec : ${failure.statement} => ${failure.message}`);
    }
  } else {
    console.log("[instance-de-test] création du schéma (drizzle-kit push)…");
    await pushSchema(env);
  }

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
