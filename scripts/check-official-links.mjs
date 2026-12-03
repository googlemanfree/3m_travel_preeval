#!/usr/bin/env node
/**
 * Contrôle des sources officielles : liens morts et dates de vérification trop anciennes.
 * LECTURE SEULE : requêtes HEAD/GET sur les sites officiels, aucune écriture, aucune date modifiée.
 *
 *   node scripts/check-official-links.mjs              # liens + dates (seuil 45 jours)
 *   node scripts/check-official-links.mjs --days 30    # autre seuil de fraîcheur
 *   node scripts/check-official-links.mjs --no-network # dates seulement (hors ligne)
 *
 * Verdict par lien :
 *  - MORT        : le site répond 404 ou 410 → à corriger (trouver la nouvelle adresse officielle sur le site de l'autorité).
 *  - À VÉRIFIER  : 403 (blocage anti-robot), délai dépassé, erreur de certificat, etc. → NON concluant, à ouvrir à la main.
 *  - OK          : réponse 2xx/3xx.
 * Le code de sortie est 1 uniquement s'il existe un lien MORT.
 * Une date de vérification ne se met à jour qu'après une vraie relecture de la source par une personne.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const daysIndex = args.indexOf("--days");
const maxAgeDays = daysIndex >= 0 ? Number(args[daysIndex + 1]) || 45 : 45;
const offline = args.includes("--no-network");

// Toutes les données publiques du dépôt qui citent des sites officiels (hors tests).
const DIRS = ["shared", "client/src/data", "client/src/lib"];
const walk = (dir) => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? walk(join(dir, entry.name)) : /\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [join(dir, entry.name)] : []);
const FILES = DIRS.flatMap(walk);
// Exemple d'usage : `node scripts/check-official-links.mjs --no-network` ne fait aucune requête.
const MONTHS = { janvier: 0, février: 1, fevrier: 1, mars: 2, avril: 3, mai: 4, juin: 5, juillet: 6, août: 7, aout: 7, septembre: 8, octobre: 9, novembre: 10, décembre: 11, decembre: 11 };

export function parseFrenchOrIsoDate(text) {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (iso) return new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3]));
  const fr = /^(\d{1,2})(?:er)?\s+([A-Za-zéûè]+)\s+(\d{4})$/.exec(text.trim());
  if (fr && MONTHS[fr[2].toLowerCase()] !== undefined) return new Date(Date.UTC(+fr[3], MONTHS[fr[2].toLowerCase()], +fr[1]));
  return null;
}

export function collect(files = FILES) {
  const urls = new Map(); // url -> fichiers
  const dates = []; // { file, label, value, date }
  for (const file of files) {
    const src = readFileSync(join(root, file), "utf8");
    for (const m of src.matchAll(/https?:\/\/[^\s"'`<>\\]+/g)) {
      let url = m[0].replace(/[.,;]+$/, "");
      // Une parenthèse fermante finale n'appartient à l'adresse que si elle ferme une parenthèse ouverte dans l'adresse
      // (fichiers Wikimedia : ...File:Nom_(détail)).
      while (url.endsWith(")") && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length) url = url.slice(0, -1);
      if (/^https?:\/\/(www\.)?(w3\.org|schema\.org|exemple|example)/.test(url)) continue;
      // Modèles de liens construits par le code (${...}) et réseaux sociaux : pas des sources officielles.
      if (/[${}]/.test(url) || /^https?:\/\/(wa\.me|api\.whatsapp\.com|(www\.)?facebook\.com|localhost)/.test(url)) continue;
      if (!urls.has(url)) urls.set(url, new Set());
      urls.get(url).add(file);
    }
    for (const m of src.matchAll(/(consultedOn|verifiedAt)"?:\s*"([^"]+)"/g)) {
      const date = parseFrenchOrIsoDate(m[2]);
      if (date) dates.push({ file, label: m[1], value: m[2], date });
    }
  }
  return { urls, dates };
}

async function probe(url) {
  const headers = { "User-Agent": "Mozilla/5.0 (compatible; 3M-controle-sources/1.0)" };
  for (const method of ["HEAD", "GET"]) {
    try {
      const res = await fetch(url, { method, headers, redirect: "follow", signal: AbortSignal.timeout(20000) });
      // Beaucoup de sites répondent 404/403 à HEAD alors que la page existe : tout échec HEAD est reconfirmé par un vrai GET.
      if (method === "HEAD" && res.status >= 400) continue;
      return res.status;
    } catch (error) {
      if (method === "GET") return `erreur : ${String(error?.cause?.code || error?.name || error).slice(0, 40)}`;
    }
  }
  return "?";
}

async function main() {
  const { urls, dates } = collect();
  let dead = 0;

  console.log(`Sources officielles : ${urls.size} liens, ${dates.length} dates de vérification\n`);

  if (!offline) {
    const list = [...urls.keys()];
    const results = new Map();
    let next = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (next < list.length) { const url = list[next++]; results.set(url, await probe(url)); }
    }));
    const bucket = { ok: [], dead: [], unsure: [] };
    for (const url of list) {
      const status = results.get(url);
      if (status === 404 || status === 410) bucket.dead.push([url, status]);
      else if (typeof status === "number" && status < 400) bucket.ok.push(url);
      else bucket.unsure.push([url, status]);
    }
    dead = bucket.dead.length;
    console.log(`LIENS : ${bucket.ok.length} OK, ${bucket.dead.length} MORT(S), ${bucket.unsure.length} à vérifier (non concluant)\n`);
    for (const [url, status] of bucket.dead) console.log(`✘ MORT ${status}  ${url}\n    utilisé dans : ${[...urls.get(url)].join(", ")}`);
    if (bucket.unsure.length) console.log("\nÀ vérifier à la main (blocage anti-robot, délai ou certificat : le lien n'est pas forcément cassé) :");
    for (const [url, status] of bucket.unsure) console.log(`? ${String(status).padEnd(22)} ${url}`);
    console.log("");
  }

  const now = Date.now();
  const old = dates.filter((d) => (now - d.date.getTime()) / 86400000 > maxAgeDays);
  const byValue = new Map();
  for (const d of old) byValue.set(`${d.value} (${Math.floor((now - d.date.getTime()) / 86400000)} jours)`, (byValue.get(`${d.value} (${Math.floor((now - d.date.getTime()) / 86400000)} jours)`) || 0) + 1);
  console.log(`DATES : ${old.length} sur ${dates.length} datent de plus de ${maxAgeDays} jours`);
  for (const [label, count] of [...byValue.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${count} × vérifié le ${label}`);
  if (old.length) console.log("  → à relire sur la source officielle avant de changer une date (aucune date n'est modifiée par ce script).");

  return dead;
}

// Exécuté seulement en ligne de commande (les tests importent collect / parseFrenchOrIsoDate sans lancer les requêtes).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit((await main()) > 0 ? 1 : 0);
}
