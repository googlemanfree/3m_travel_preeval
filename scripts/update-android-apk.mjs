// Remplace l'APK proposé au téléchargement sur le site et met à jour son empreinte dans shared/mobileApp.ts.
// Usage : node scripts/update-android-apk.mjs <chemin-de-l-apk> [version]
// L'APK vient de l'artefact « 3m-travel-agency-android-debug » du workflow mobile-build (ou de mobile-release une fois signé).
import { copyFileSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

const [source, version = "1.0"] = process.argv.slice(2);
if (!source) { console.error("Usage : node scripts/update-android-apk.mjs <apk> [version]"); process.exit(1); }
const data = readFileSync(source);
if (data.subarray(0, 2).toString() !== "PK") { console.error("Ce fichier n'est pas un APK (archive zip attendue)."); process.exit(1); }
const dest = resolve("client/public/telechargements/3m-travel-agency-android.apk");
copyFileSync(source, dest);
const sha256 = createHash("sha256").update(data).digest("hex");
const sizeMb = Math.round((statSync(dest).size / 1024 / 1024) * 10) / 10;
const cfgPath = resolve("shared/mobileApp.ts");
let cfg = readFileSync(cfgPath, "utf8");
cfg = cfg.replace(/sha256: "[0-9a-f]*"/, `sha256: "${sha256}"`).replace(/sizeMb: [0-9.]+/, `sizeMb: ${sizeMb}`).replace(/version: "[^"]*"/, `version: "${version}"`);
writeFileSync(cfgPath, cfg);
console.log(`APK copié (${sizeMb} Mo), SHA-256 ${sha256}`);
