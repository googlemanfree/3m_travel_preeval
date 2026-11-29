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
  const { stdout, stderr } = await run("npx", ["drizzle-kit", "push", "--force"], { env: { ...env }, timeout: 300_000, maxBuffer: 20 * 1024 * 1024 });
  const tail = `${stdout}\n${stderr}`.split("\n").filter(Boolean).slice(-4).join(" | ");
  console.log(`[instance-de-test] schéma créé : ${tail.slice(0, 300)}`);
}

export const testInstanceEnabled = (value: string | undefined = process.env.RUN_MIGRATIONS) => value === "1";

export async function bootstrapTestInstance(db: Db, env: NodeJS.ProcessEnv = process.env): Promise<{ migrated: boolean; adminReady: boolean }> {
  if (!testInstanceEnabled(env.RUN_MIGRATIONS)) return { migrated: false, adminReady: false };
  console.log("[instance-de-test] création du schéma (drizzle-kit push)…");
  await pushSchema(env);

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
