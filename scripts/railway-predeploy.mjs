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
process.exit(result.status ?? 1);
