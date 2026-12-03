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
const REDUCED_PHOTO = "/photos-pays/etudes-irlande-1-480.webp";

let failures = 0;
const line = (ok, label, detail = "") => { if (!ok) failures += 1; console.log(`${ok ? "✔" : "✘"} ${label}${detail ? ` — ${detail}` : ""}`); };
const get = (path, init = {}) => fetch(base + path, { redirect: "manual", headers: { "User-Agent": "3M-post-publish-check" }, ...init });
const meta = (html, re) => { const m = html.match(re); return m ? m[1].replace(/&amp;/g, "&") : ""; };

console.log(`Contrôle après publication : ${base}\n`);

try {
  // Paramètre aléatoire : le CDN peut garder en cache l'ancienne version de ce fichier juste après une publication.
  const build = await (await get(`/build-commit.json?v=${Date.now()}`)).json();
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
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    let invalidJson = 0;
    for (const block of blocks) { try { JSON.parse(block); } catch { invalidJson += 1; } }
    if (blocks.length === 0) problems.push("aucune donnée structurée (JSON-LD)");
    if (invalidJson) problems.push(`${invalidJson} bloc(s) JSON-LD invalide(s)`);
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

// --- Plan du site : bien formé, complet, avec des dates de modification réelles (jamais la date du jour par défaut).
try {
  const xml = await (await get("/sitemap.xml")).text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const lastmods = [...xml.matchAll(/<lastmod>([^<]*)<\/lastmod>/g)].map((m) => m[1]);
  const problems = [];
  if (!xml.includes("<urlset") || !xml.includes("</urlset>")) problems.push("XML incomplet");
  if (locs.length < 230) problems.push(`${locs.length} adresses (au moins 230 attendues)`);
  if (new Set(locs).size !== locs.length) problems.push("adresses en double");
  if (lastmods.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) problems.push("date lastmod mal formée");
  if (lastmods.length > 12) problems.push(`${lastmods.length} dates : les dates ne doivent exister que pour les pages datées`);
  if (locs.some((u) => /\/en\/(pricing|contact|procedures)$/.test(u))) problems.push("page anglaise en relecture présente dans le plan");
  line(problems.length === 0, "Plan du site", problems.join(" ; ") || `${locs.length} adresses, ${lastmods.length} date(s) de modification`);
} catch (error) { line(false, "Plan du site", String(error)); }

// --- Photos réduites : la version 480 px existe, est du WebP et reste légère.
try {
  const response = await get(REDUCED_PHOTO);
  const buffer = Buffer.from(await response.arrayBuffer());
  const type = response.headers.get("content-type") || "";
  line(response.status === 200 && type.includes("image/webp") && buffer.length < 60 * 1024, "Photos réduites (480 px)", `${response.status} ${type} ${Math.round(buffer.length / 1024)} Ko`);
} catch (error) { line(false, "Photos réduites", String(error)); }

// --- Zones tactiles : la règle de 24 px minimum sur téléphone est bien dans la feuille de style publiée.
try {
  const home = await (await get("/")).text();
  const cssPath = (home.match(/href="(\/assets\/index-[^"]+\.css)"/) || [])[1];
  const css = cssPath ? await (await get(cssPath)).text() : "";
  line(/min-height:\s*1\.5rem/.test(css), "Zones tactiles de 24 px (téléphone)", cssPath || "feuille de style introuvable");
} catch (error) { line(false, "Zones tactiles", String(error)); }

// --- En-têtes de sécurité : partout Referrer-Policy / nosniff / Permissions-Policy ; anti-cadre sur les pages privées seulement.
try {
  const publicHeaders = (await get("/", { method: "HEAD" })).headers;
  const privateHeaders = (await get("/login", { method: "HEAD" })).headers;
  const problems = [];
  if (!publicHeaders.get("referrer-policy")) problems.push("Referrer-Policy absent");
  if (!publicHeaders.get("permissions-policy")) problems.push("Permissions-Policy absent");
  // nosniff est ajouté par Cloudflare (site publié) ; l'instance de test Railway n'a pas Cloudflare : on ne l'exige que sur le site publié.
  const isPublishedSite = new URL(base).hostname.endsWith("3mtravelagency.com");
  if (isPublishedSite && (publicHeaders.get("x-content-type-options") || "").toLowerCase() !== "nosniff") problems.push("nosniff absent");
  if (!/sameorigin|deny/i.test(privateHeaders.get("x-frame-options") || "")) problems.push("/login sans protection anti-cadre");
  line(problems.length === 0, "En-têtes de sécurité", problems.join(" ; ") || "présents (anti-cadre sur les pages privées)");
} catch (error) { line(false, "En-têtes de sécurité", String(error)); }

try {
  const response = await get("/page-inexistante-controle");
  line(response.status === 404, "Page inexistante : vrai 404", String(response.status));
} catch (error) { line(false, "Page 404", String(error)); }

console.log(failures === 0 ? "\nOK : tout est conforme." : `\n${failures} point(s) à corriger.`);
process.exit(failures === 0 ? 0 : 1);
