/**
 * Régénère le schéma de référence drizzle/baseline/0000_baseline.sql depuis drizzle/schema.ts (aucune base requise).
 *
 *   pnpm db:baseline
 *
 * À relancer quand une table est ajoutée ou modifiée : le test server/schemaReference.test.ts échoue sinon.
 * Ce fichier sert à construire une base VIDE (instance de test, reprise après sinistre). Il ne remplace pas la chaîne de migrations de la base existante.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "drizzle", "baseline");
rmSync(out, { recursive: true, force: true });
const configPath = path.join(root, "drizzle.baseline.tmp.config.ts");
writeFileSync(configPath, `import { defineConfig } from "drizzle-kit";\nexport default defineConfig({ schema: "./drizzle/schema.ts", out: "./drizzle/baseline", dialect: "mysql", dbCredentials: { url: "mysql://x:y@127.0.0.1:3306/x" } });\n`);
const run = spawnSync("npx", ["drizzle-kit", "generate", "--config", configPath, "--name", "baseline"], { cwd: root, stdio: "inherit" });
rmSync(configPath, { force: true });
if ((run.status ?? 1) !== 0) process.exit(run.status ?? 1);

// MySQL 8 refuse une clé de plus de 3 072 octets (utf8mb4 : 4 octets par caractère). Une contrainte UNIQUE sur un varchar très long
// (ex. varchar(2000)) est donc écrite avec un préfixe de 512 caractères (2 048 octets) : l'unicité porte sur ce préfixe.
const MAX_FULL_KEY_CHARS = 768;
const PREFIX_CHARS = 512;
const file = path.join(out, readdirSync(out).find((name) => name.endsWith(".sql")));
const fixed = readFileSync(file, "utf8").replace(/CREATE TABLE `\w+` \([\s\S]*?\n\);/g, (table) => {
  const lengths = Object.fromEntries([...table.matchAll(/^\t`(\w+)` varchar\((\d+)\)/gm)].map((match) => [match[1], Number(match[2])]));
  return table.replace(/UNIQUE\(`(\w+)`\)/g, (whole, column) => (lengths[column] > MAX_FULL_KEY_CHARS ? `UNIQUE(\`${column}\`(${PREFIX_CHARS}))` : whole));
});
writeFileSync(file, fixed);
process.exit(0);
