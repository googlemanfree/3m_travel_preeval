/**
 * Étape exécutée par Railway AVANT chaque démarrage (railway.toml : preDeployCommand).
 * Applique les migrations de la base uniquement si RUN_MIGRATIONS=1 : à activer sur une instance de test dont la base est la sienne.
 * Sur toute autre instance (production comprise), la variable est absente et rien n'est touché.
 */
import { spawnSync } from "node:child_process";

if (process.env.RUN_MIGRATIONS !== "1") {
  console.log("[predeploy] RUN_MIGRATIONS absent : aucune migration appliquée.");
  process.exit(0);
}
if (!process.env.DATABASE_URL) {
  console.error("[predeploy] DATABASE_URL manquante : migrations impossibles.");
  process.exit(1);
}
console.log("[predeploy] application des migrations (drizzle-kit migrate)…");
const result = spawnSync("npx", ["drizzle-kit", "migrate"], { stdio: "inherit", env: process.env });
if ((result.status ?? 1) !== 0) process.exit(result.status ?? 1);

// Instance de test seulement : un compte administrateur de test, ouvert par un jeton de session connu de celui qui monte l'instance
// (la connexion normale passe par un code envoyé par e-mail, impossible sans serveur d'envoi). Jamais sans RUN_MIGRATIONS=1.
const token = process.env.TEST_ADMIN_SESSION_TOKEN;
if (token) {
  if (token.length < 40) { console.error("[predeploy] TEST_ADMIN_SESSION_TOKEN trop court (40 caractères minimum)."); process.exit(1); }
  const mysql = await import("mysql2/promise");
  const connection = await mysql.createConnection(process.env.DATABASE_URL);
  try {
    await connection.execute(
      `INSERT INTO admin_accounts (email, adminType, role, fullName, status, requiresPasswordChange, sessionToken, sessionExpiresAt, lastActivityAt)
       VALUES (?, 'evaluation', 'admin', 'Administrateur de test', 'active', 0, ?, DATE_ADD(NOW(), INTERVAL 7 DAY), NOW())
       ON DUPLICATE KEY UPDATE sessionToken = VALUES(sessionToken), sessionExpiresAt = VALUES(sessionExpiresAt), status = 'active', requiresPasswordChange = 0`,
      ["admin-test@instance-de-test.invalid", token],
    );
    console.log("[predeploy] compte administrateur de test prêt (session valable 7 jours).");
  } finally {
    await connection.end();
  }
}
process.exit(0);
