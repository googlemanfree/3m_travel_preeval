/**
 * Régénère le schéma de référence drizzle/baseline/0000_baseline.sql depuis drizzle/schema.ts (aucune base requise).
 *
 *   pnpm db:baseline
 *
 * À relancer quand une table est ajoutée ou modifiée : le test server/schemaReference.test.ts échoue sinon.
 * Ce fichier sert à construire une base VIDE (instance de test, reprise après sinistre). Il ne remplace pas la chaîne de migrations de la base existante.
 */
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "drizzle", "baseline");
rmSync(out, { recursive: true, force: true });
const configPath = path.join(root, "drizzle.baseline.tmp.config.ts");
writeFileSync(configPath, `import { defineConfig } from "drizzle-kit";\nexport default defineConfig({ schema: "./drizzle/schema.ts", out: "./drizzle/baseline", dialect: "mysql", dbCredentials: { url: "mysql://x:y@127.0.0.1:3306/x" } });\n`);
const run = spawnSync("npx", ["drizzle-kit", "generate", "--config", configPath, "--name", "baseline"], { cwd: root, stdio: "inherit" });
rmSync(configPath, { force: true });
process.exit(run.status ?? 1);
