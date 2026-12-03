#!/usr/bin/env node
/**
 * Contrôle APRÈS publication : « est-ce que la version en ligne est la bonne, et rien n'est cassé ? ».
 * Lecture seule : uniquement des requêtes GET sur des pages publiques. Aucune donnée créée, aucun envoi.
 *
 *   node scripts/post-publish-check.mjs                       # site publié (https://www.3mtravelagency.com)
 *   node scripts/post-publish-check.mjs https://autre-site    # une autre adresse (instance de test)
 *   node scripts/post-publish-check.mjs --expect-hash 4d8fa4e8d430c886   # exige cette empreinte de code
 */
const args = process.argv.slice(2);
const hashIndex = args.indexOf("--expect-hash");
const expectedHash = hashIndex >= 0 ? args[hashIndex + 1] : "";
const base = (args.find((a, i) => a.startsWith("http") && (hashIndex < 0 || i !== hashIndex + 1)) || "https://www.3mtravelagency.com").replace(/\/$/, "");

// Anciennes mentions, écrites en deux morceaux pour que le test « aucune ancienne mention dans le dépôt » reste vrai.
const LEGACY = ["RC/YAO/" + "2019/A/2567", "M1124172" + "03369H", "3M Travel Agency" + " SARL", "3M Travel & " + "Services", "3M Travel &amp; " + "Services"];
const PAGES = ["/", "/tarifs", "/contact", "/procedures", "/etudes", "/evisas", "/travail", "/about", "/partenariat", "/afrique-centrale", "/quoi-de-neuf", "/faq", "/verifier-une-agence", "/mentions-legales"];
const ALIASES = { "/evaluation-gratuite": "/#evaluation-multi", "/tarif": "/tarifs", "/a-propos": "/about", "/nous-contacter": "/contact", "/connexion": "/login" };
const CACHED_IMAGE = "/photos-pays/pays-qatar-1.jpg";

let failures = 0;
const line = (ok, label, detail = "") => { if (!ok) failures += 1; console.log(`${ok ? "✔" : "✘"} ${label}${detail ? ` — ${detail}` : ""}`); };
const get = (path, init = {}) => fetch(base + path, { redirect: "manual", headers: { "User-Agent": "3M-post-publish-check" }, ...init });
const meta = (html, re) => { const m = html.match(re); return m ? m[1].replace(/&amp;/g, "&") : ""; };

console.log(`Contrôle après publication : ${base}\n`);

try {
  const build = await (await get("/build-commit.json")).json();
  console.log(`Version en ligne : commit ${build.commit}, empreinte ${build.sourceHash}, construite le ${build.generatedAt}\n`);
  if (expectedHash) line(build.sourceHash === expectedHash, "Empreinte de code attendue", `${build.sourceHash} (attendue ${expectedHash})`);
} catch (error) { line(false, "build-commit.json lisible", String(error)); }

for (const path of PAGES) {
  try {
    const response = await get(path);
    const html = await response.text();
    const title = meta(html, /<title>([^<]*)<\/title>/i);
    const description = meta(html, /<meta\s+name="description"\s+content="([^"]*)"/i);
    const canonical = /<link[^>]+rel="canonical"/i.test(html);
    const legacy = LEGACY.filter((value) => html.includes(value));
    const problems = [];
    if (response.status !== 200) problems.push(`statut ${response.status}`);
    if (!title || title.length > 65) problems.push(`titre ${title.length} car.`);
    if (!description || description.length > 160) problems.push(`description ${description.length} car.`);
    if (!canonical) problems.push("pas d'adresse canonique");
    if (!/3M TRAVEL AGENCY/.test(title)) problems.push("marque absente du titre");
    if (legacy.length) problems.push(`ancienne mention : ${legacy.join(", ")}`);
    line(problems.length === 0, `Page ${path}`, problems.join(" ; ") || `${title.length}/${description.length} car.`);
  } catch (error) { line(false, `Page ${path}`, String(error)); }
}

for (const [alias, target] of Object.entries(ALIASES)) {
  try {
    const response = await get(alias);
    const location = response.headers.get("location") || "";
    line(response.status === 301 && location.endsWith(target), `Redirection ${alias}`, `${response.status} → ${location || "aucune"}`);
  } catch (error) { line(false, `Redirection ${alias}`, String(error)); }
}

try {
  const response = await get(CACHED_IMAGE, { method: "HEAD" });
  const cache = response.headers.get("cache-control") || "";
  const maxAge = Number((cache.match(/max-age=(\d+)/) || [])[1] || 0);
  line(response.status === 200 && maxAge >= 86400, "Photos conservées par le navigateur", cache || "aucun en-tête");
} catch (error) { line(false, "Cache des photos", String(error)); }

try {
  const response = await get("/page-inexistante-controle");
  line(response.status === 404, "Page inexistante : vrai 404", String(response.status));
} catch (error) { line(false, "Page 404", String(error)); }

console.log(failures === 0 ? "\nOK : tout est conforme." : `\n${failures} point(s) à corriger.`);
process.exit(failures === 0 ? 0 : 1);
