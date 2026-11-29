/**
 * Copie les fichiers du stockage Manus vers un stockage S3, en gardant les MÊMES clés (les adresses « /manus-storage/<clé> » enregistrées
 * en base restent valables). Lecture seule côté Manus : seuls des liens de lecture signés sont demandés, rien n'y est écrit ni supprimé.
 *
 *   # 1. Voir ce qui serait copié (par défaut, ne copie rien) :
 *   DATABASE_URL=<copie de la base> BUILT_IN_FORGE_API_URL=... BUILT_IN_FORGE_API_KEY=... \
 *   S3_BUCKET=... S3_ACCESS_KEY_ID=... S3_SECRET_ACCESS_KEY=... S3_ENDPOINT=... npx tsx scripts/copy-storage-to-s3.mts
 *   # 2. Copier réellement (reprend où il s'est arrêté : les fichiers déjà présents sont ignorés) :
 *   ... npx tsx scripts/copy-storage-to-s3.mts --apply
 *
 * DATABASE_URL doit être celle d'une COPIE de la base (jamais d'écriture : seules des lectures sont faites).
 */
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { extractStorageKeys } from "../shared/storedFileUrl";
import { s3Exists, s3Put } from "../server/storageS3";

const apply = process.argv.includes("--apply");
const url = process.env.DATABASE_URL;
const forgeUrl = process.env.BUILT_IN_FORGE_API_URL?.replace(/\/+$/, "");
const forgeKey = process.env.BUILT_IN_FORGE_API_KEY;
if (!url || !forgeUrl || !forgeKey) { console.error("Il faut DATABASE_URL (copie de la base), BUILT_IN_FORGE_API_URL et BUILT_IN_FORGE_API_KEY."); process.exit(1); }
if (!process.env.S3_BUCKET || !process.env.S3_ACCESS_KEY_ID || !process.env.S3_SECRET_ACCESS_KEY) { console.error("Il faut S3_BUCKET, S3_ACCESS_KEY_ID et S3_SECRET_ACCESS_KEY (et S3_ENDPOINT hors AWS)."); process.exit(1); }

const db = drizzle({ connection: { uri: url } });
const [columns] = (await db.execute(sql`SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND data_type IN ('varchar','text','mediumtext','longtext','json') ORDER BY table_name`)) as unknown as [Array<{ t: string; c: string }>];

const keys = new Set<string>();
for (const { t, c } of columns) {
  const [rows] = (await db.execute(sql.raw(`SELECT \`${c}\` AS v FROM \`${t}\` WHERE \`${c}\` LIKE '%/manus-storage/%'`))) as unknown as [Array<{ v: unknown }>];
  for (const row of rows) for (const key of extractStorageKeys(typeof row.v === "string" ? row.v : JSON.stringify(row.v))) keys.add(key);
}
console.log(`${keys.size} fichier(s) cité(s) dans ${columns.length} colonnes texte.`);

let copied = 0, skipped = 0, missing = 0, failed = 0;
for (const key of keys) {
  if ((await s3Exists(key)) === true) { skipped += 1; continue; }
  if (!apply) { copied += 1; continue; }
  try {
    const presign = await fetch(new URL(`v1/storage/presign/get?path=${encodeURIComponent(key)}`, `${forgeUrl}/`), { headers: { Authorization: `Bearer ${forgeKey}` } });
    if (presign.status === 404) { missing += 1; console.warn(`absent chez Manus : ${key}`); continue; }
    if (!presign.ok) throw new Error(`presign ${presign.status}`);
    const source = await fetch(((await presign.json()) as { url: string }).url);
    if (!source.ok) throw new Error(`lecture ${source.status}`);
    await s3Put(key, Buffer.from(await source.arrayBuffer()), source.headers.get("content-type") || "application/octet-stream");
    copied += 1;
  } catch (error) {
    failed += 1;
    console.error(`échec : ${key} — ${error instanceof Error ? error.message : error}`);
  }
}
console.log(`${apply ? "Copiés" : "À copier"} : ${copied} · déjà présents : ${skipped} · absents chez Manus : ${missing} · échecs : ${failed}${apply ? "" : "  (ajoutez --apply pour copier)"}`);
process.exit(failed ? 1 : 0);
