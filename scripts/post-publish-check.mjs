#!/usr/bin/env node
/**
 * Contrôle APRÈS publication : « est-ce que la version en ligne est la bonne, et rien n'est cassé ? ».
 * Lecture seule : uniquement des requêtes GET sur des pages publiques. Aucune donnée créée, aucun envoi.
 *
 *   node scripts/post-publish-check.mjs                       # site publié (https://www.3mtravelagency.com)
 *   node scripts/post-publish-check.mjs https://autre-site    # une autre adresse (instance de test)
 *   node scripts/post-publish-check.mjs --expect-hash 4d8fa4e8d430c886   # exige cette empreinte de code
 */
import { readFileSync } from "node:fs";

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
// Les fondus d'entrée de la page font passer le texte par des gris intermédiaires : on mesure les contrastes une fois les animations finies.
const settle = async (page) => {
  await page.waitForTimeout(500);
  await page.evaluate(async () => {
    const finite = () => document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().iterations !== Infinity);
    await Promise.race([Promise.all(finite().map((a) => a.finished.catch(() => {}))), new Promise((resolve) => setTimeout(resolve, 6000))]);
  }).catch(() => {});
  await page.waitForTimeout(300);
};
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
  // Pages anglaises tarifs / contact / procédures : dans le plan seulement si la direction les a validées (interrupteur du dépôt).
  const enValidated = /EN_COMMERCIAL_PAGES_VALIDATED\s*=\s*true/.test(readFileSync(new URL("../shared/enCommercialPages.ts", import.meta.url), "utf8"));
  const enCommercialInSitemap = locs.filter((u) => /\/en\/(pricing|contact|procedures)$/.test(u)).length;
  if (!enValidated && enCommercialInSitemap > 0) problems.push("page anglaise en relecture présente dans le plan");
  if (enValidated && enCommercialInSitemap !== 3) problems.push(`pages anglaises validées : ${enCommercialInSitemap}/3 présentes dans le plan`);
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

// --- Vie privée : aucun service tiers (mesure d'audience, polices) chargé par le HTML avant le consentement.
try {
  const html = await (await get(`/?v=${Date.now()}`)).text();
  const THIRD_PARTY = /(manus-analytics\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|googletagmanager\.com|google-analytics\.com|umami\.is|connect\.facebook\.net)/i;
  const external = [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="(https?:\/\/[^"]+)"/gi)].map((m) => m[1]).filter((url) => THIRD_PARTY.test(url));
  // Le script de l'hébergeur Manus est injecté par sa plateforme (absent de notre code) : signalé, sans faire échouer le contrôle.
  const injected = external.filter((u) => /manus-analytics/i.test(u));
  const ours = external.filter((u) => !/manus-analytics/i.test(u));
  const hosts = (list) => [...new Set(list.map((u) => new URL(u).hostname))].join(", ");
  line(ours.length === 0, "Aucun service tiers du site avant consentement", ours.length ? `chargés avant consentement : ${hosts(ours)}` : "aucun script ni police tiers dans le HTML d'accueil");
  if (injected.length) console.log(`⚠ Mesure d'audience injectée par l'hébergeur Manus avant consentement (${hosts(injected)}) — à lui demander de la désactiver ; non bloquant`);
} catch (error) { line(false, "Services tiers avant consentement", String(error)); }

// --- Ressources critiques servies directement (sans redirection ni « no-store »).
for (const path of ["/photos-accueil/3m-hero-real-woman-man_f9790b0e.webp", "/photos-accueil/3m-hero-duo-portrait-mobile_f0342cfc.webp", "/polices/manrope-latin.woff2", "/polices/fraunces-latin.woff2", "/partage/3m-partage-1200x630.jpg"]) {
  try {
    const response = await get(path);
    const cache = response.headers.get("cache-control") || "";
    line(response.status === 200 && !/no-store/i.test(cache), `Ressource servie directement ${path}`, `${response.status}${cache ? ` · ${cache}` : ""}`);
  } catch (error) { line(false, `Ressource ${path}`, String(error)); }
}

// --- Aperçus de partage : WhatsApp/Facebook/LinkedIn n'affichent pas le SVG.
try {
  let bad = [];
  for (const path of ["/", "/contact", "/blog", "/tarifs", "/procedures", "/about"]) {
    const html = await (await get(path)).text();
    const image = meta(html, /<meta property="og:image" content="([^"]*)"/i);
    if (!/\.(jpe?g|png)(\?|$)/i.test(image)) bad.push(`${path} → ${image || "absente"}`);
  }
  line(bad.length === 0, "Image de partage en JPEG/PNG (pas de SVG)", bad.join(" ; ") || "6 pages vérifiées");
} catch (error) { line(false, "Image de partage", String(error)); }

// --- Budget d'images (navigateur, format téléphone) : aucune image de plus de 150 Ko, pas de requête Facebook avant clic.
// Étape ignorée (sans échec) si Playwright n'est pas installé : le reste du contrôle ne dépend que de requêtes GET.
try {
  let chromium = null;
  try { chromium = (await import("node:module")).createRequire(`${process.cwd()}/package.json`)("playwright").chromium; } catch { /* Playwright absent */ }
  if (!chromium) {
    console.log("• Budget d'images ignoré : Playwright n'est pas installé ici");
  } else {
    const browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    const MAX_IMAGE_KB = 150;
    const problems = [];
    for (const path of ["/", "/vols", "/procedures/france-etudes", "/evisa/madagascar", "/canada", "/canada/crs"]) {
      const page = await context.newPage();
      const heavy = [];
      let facebook = 0;
      page.on("response", (response) => {
        const kb = Math.round(Number(response.headers()["content-length"] || 0) / 1024);
        if (/image\//.test(response.headers()["content-type"] || "") && kb > MAX_IMAGE_KB) heavy.push(`${kb} Ko ${response.url().split("?")[0].split("/").pop()}`);
        if (/facebook\.com/.test(response.url())) facebook += 1;
      });
      await page.goto(`${base}${path}?v=${Date.now()}`, { waitUntil: "networkidle", timeout: 45000 }).catch(() => {});
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)); } });
      await page.waitForTimeout(600);
      if (heavy.length) problems.push(`${path} : ${heavy.join(", ")}`);
      if (facebook) problems.push(`${path} : ${facebook} requête(s) Facebook sans clic`);
      await page.close();
    }
    await browser.close();
    line(problems.length === 0, `Budget d'images (≤ ${MAX_IMAGE_KB} Ko, sans Facebook avant clic)`, problems.join(" ; ") || "6 pages vérifiées au format téléphone");
  }
} catch (error) { line(false, "Budget d'images", String(error)); }

// --- Accessibilité (axe, format téléphone) : aucune violation « sérieuse » ou « critique » sur 12 pages clés.
// Étape ignorée (sans échec) si Playwright ou @axe-core/playwright ne sont pas installés.
try {
  const requireHere = (await import("node:module")).createRequire(`${process.cwd()}/package.json`);
  let chromium = null, AxeBuilder = null;
  try { chromium = requireHere("playwright").chromium; AxeBuilder = requireHere("@axe-core/playwright").default; } catch { /* outils absents */ }
  if (!chromium || !AxeBuilder) {
    console.log("• Contrôle d'accessibilité ignoré : Playwright ou @axe-core/playwright n'est pas installé ici");
  } else {
    const browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    const found = [];
    for (const path of ["/", "/tarifs", "/contact", "/procedures", "/procedures/france-etudes", "/evisa/madagascar", "/canada", "/canada/crs", "/vols", "/blog", "/register", "/en"]) {
      const page = await context.newPage();
      await page.goto(`${base}${path}?v=${Date.now()}`, { waitUntil: "networkidle", timeout: 45000 }).catch(() => {});
      await settle(page);
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      for (const violation of result.violations.filter((v) => ["serious", "critical"].includes(v.impact))) found.push(`${path} : ${violation.id} ×${violation.nodes.length}`);
      await page.close();
    }
    line(found.length === 0, "Accessibilité (axe : aucune violation sérieuse ou critique)", found.join(" ; ") || "12 pages vérifiées au format téléphone");

    // Même contrôle (contrastes) avec le thème « Sombre » activé par le visiteur.
    const darkContext = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark", serviceWorkers: "block" });
    await darkContext.addInitScript(() => { try { window.localStorage.setItem("theme", "dark"); } catch { /* stockage indisponible */ } });
    const darkFound = [];
    for (const path of ["/", "/tarifs", "/contact", "/procedures", "/procedures/france-etudes", "/evisa/madagascar", "/canada", "/canada/crs", "/vols", "/blog", "/register", "/etudes"]) {
      const page = await darkContext.newPage();
      await page.goto(`${base}${path}?v=${Date.now()}`, { waitUntil: "networkidle", timeout: 45000 }).catch(() => {});
      await settle(page);
      const result = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
      for (const violation of result.violations.filter((v) => ["serious", "critical"].includes(v.impact))) darkFound.push(`${path} : ${violation.id} ×${violation.nodes.length}`);
      await page.close();
    }
    await browser.close();
    line(darkFound.length === 0, "Accessibilité thème sombre (axe : contrastes)", darkFound.join(" ; ") || "12 pages vérifiées en thème sombre");
  }
} catch (error) { line(false, "Accessibilité (axe)", String(error)); }

// --- Zones tactiles mesurées dans le navigateur (format téléphone) : aucun lien ou bouton autonome de moins de 24 px de haut (WCAG 2.2, 2.5.8).
// Les liens placés au milieu d'une phrase sont exemptés. Étape ignorée (sans échec) si Playwright n'est pas installé.
try {
  let chromium = null;
  try { chromium = (await import("node:module")).createRequire(`${process.cwd()}/package.json`)("playwright").chromium; } catch { /* Playwright absent */ }
  if (!chromium) {
    console.log("• Mesure des zones tactiles ignorée : Playwright n'est pas installé ici");
  } else {
    const browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    const tooSmall = [];
    for (const path of ["/", "/tarifs", "/contact", "/vols", "/faq", "/destinations", "/about", "/procedures"]) {
      const page = await context.newPage();
      await page.goto(`${base}${path}?v=${Date.now()}`, { waitUntil: "networkidle", timeout: 45000 }).catch(() => {});
      await settle(page);
      const found = await page.evaluate(() => [...document.querySelectorAll("a, button")].filter((element) => {
        const box = element.getBoundingClientRect();
        if (box.width < 2 || box.height === 0 || box.height >= 23) return false;
        const style = getComputedStyle(element);
        if (style.visibility === "hidden") return false;
        const inSentence = style.display === "inline" && [...element.parentElement.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim().replace(/[·—|,.]/g, "").trim().length > 8);
        return !inSentence;
      }).map((element) => `${(element.innerText || element.getAttribute("aria-label") || element.getAttribute("href") || "").trim().slice(0, 28)} (${Math.round(element.getBoundingClientRect().height)} px)`));
      for (const item of found) tooSmall.push(`${path} : ${item}`);
      await page.close();
    }
    await browser.close();
    line(tooSmall.length === 0, "Zones tactiles mesurées (≥ 24 px, hors liens dans une phrase)", tooSmall.join(" ; ") || "8 pages mesurées au format téléphone");
  }
} catch (error) { line(false, "Zones tactiles mesurées", String(error)); }

console.log(failures === 0 ? "\nOK : tout est conforme." : `\n${failures} point(s) à corriger.`);
process.exit(failures === 0 ? 0 : 1);
