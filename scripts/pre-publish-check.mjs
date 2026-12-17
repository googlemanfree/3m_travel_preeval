/**
 * Contrôle avant publication : à lancer avant de demander la publication à Manus.
 *
 *   node scripts/pre-publish-check.mjs                 (compile le site, puis ouvre des pages dans un vrai navigateur)
 *   node scripts/pre-publish-check.mjs --skip-build    (réutilise dist/public déjà compilé)
 *
 * 1. La commande « build » fixe une limite de mémoire suffisante (l'abandon « code 134 » vient d'un tas trop petit).
 * 2. La compilation réussit et dépasse l'indicateur de version.
 * 3. Le poids du JS chargé à l'ouverture reste dans le budget.
 * 4. Des pages clés s'ouvrent dans Chromium : aucune erreur de script, jamais de page blanche, ni message d'erreur de l'application.
 * Sortie : une ligne par contrôle, code de sortie 1 au moindre échec.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "dist", "public");
const skipBuild = process.argv.includes("--skip-build");
const BUDGET_KB = Number(process.env.ENTRY_BUDGET_KB || 900); // JS compressé chargé à l'ouverture de l'accueil (mesuré : ~775 Ko)
const PAGE_BUDGET_KB = Number(process.env.PAGE_BUDGET_KB || 1000); // idem pour les pages d'entrée les plus visitées (budget de performance mobile)
const BUDGET_PAGES = ["/etudes", "/travail", "/services", "/tarifs", "/contact", "/consultation"];
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok, detail }); console.log(`${ok ? "✔" : "✘"} ${name}${detail ? ` — ${detail}` : ""}`); };

// 1. Limite de mémoire de la commande build
const buildScript = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).scripts.build;
const limit = Number(/max-old-space-size=(\d+)/.exec(buildScript)?.[1] ?? 0);
check("Build : limite de mémoire Node ≥ 2048 Mo", limit >= 2048, `${limit || "aucune"} Mo`);

// 2. Compilation
if (!skipBuild) {
  const started = Date.now();
  const build = spawnSync("npm", ["run", "build"], { cwd: root, stdio: "pipe", encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=1024" } });
  check("Build : compilation du site", build.status === 0, build.status === 0 ? `${Math.round((Date.now() - started) / 1000)} s` : (build.stderr || build.stdout).split("\n").filter(Boolean).slice(-4).join(" | "));
}
check("Build : dist/public présent", existsSync(path.join(dist, "index.html")));

// 2 bis. Instantanés de texte du HTML initial (robots sans JavaScript) : doivent refléter les pages actuelles.
{
  const snap = spawnSync("node", ["scripts/make-prerender-snapshots.mjs", "--check"], { cwd: root, encoding: "utf8", timeout: 400000 });
  const lastLine = (snap.stdout || snap.stderr || "").trim().split("\n").filter((line) => /^[✔✘]/.test(line)).pop() || (snap.stderr || snap.stdout || "").trim().split("\n").pop() || "";
  check("HTML initial : instantanés de texte à jour", snap.status === 0, lastLine);
}
if (!existsSync(path.join(dist, "index.html"))) process.exit(1);

// 3 et 4. Serveur statique (repli sur index.html, API simulée en erreur) + navigateur
const mime = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  // Serveur d'API absent : la connexion est coupée, comme si le serveur était injoignable (le site doit rester affichable).
  if (url.startsWith("/api/")) { req.socket.destroy(); return; }
  let file = path.join(dist, url);
  if (!file.startsWith(dist) || !existsSync(file) || !path.extname(file)) file = path.join(dist, "index.html");
  const body = zlib.gzipSync(readFileSync(file));
  res.writeHead(200, { "content-type": mime[path.extname(file)] || "application/octet-stream", "content-encoding": "gzip" });
  res.end(body);
});
await new Promise((resolve) => server.listen(0, resolve));
const base = `http://localhost:${server.address().port}`;

let chromium;
try {
  const require = createRequire(import.meta.url);
  try { ({ chromium } = require("playwright")); }
  catch {
    try { ({ chromium } = require("@playwright/test")); }
    catch { ({ chromium } = require(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"))); }
  }
} catch { check("Navigateur : Playwright disponible", false, "installez playwright pour le contrôle des pages"); }

if (chromium) {
  const browser = await chromium.launch();
  const sitemap = existsSync(path.join(dist, "sitemap.xml")) ? readFileSync(path.join(dist, "sitemap.xml"), "utf8") : "";
  const fromSitemap = [...sitemap.matchAll(/<loc>[^<]*?\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1] || "/").filter((p) => !/^\/en(\/|$)/.test(p));
  const step = Math.max(1, Math.floor(fromSitemap.length / 10));
  const pages = Array.from(new Set(["/", "/tarifs", "/services", "/vols", "/contact", ...fromSitemap.filter((_, i) => i % step === 0)])).slice(0, 16);

  // Poids du JS chargé à l'ouverture de l'accueil
  const ctx = await browser.newContext();
  const home = await ctx.newPage();
  const loaded = new Map();
  home.on("response", async (r) => { try { const u = new URL(r.url()); if (u.pathname.endsWith(".js")) loaded.set(u.pathname, zlib.gzipSync(await r.body()).length); } catch { /* ignoré */ } });
  await home.goto(base + "/", { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  const totalKb = Math.round([...loaded.values()].reduce((s, n) => s + n, 0) / 1024);
  check("Poids : JS chargé à l'ouverture de l'accueil", totalKb > 0 && totalKb <= BUDGET_KB, `${totalKb} Ko compressés (budget ${BUDGET_KB})`);
  await ctx.close();

  // Budget de performance : chaque page d'entrée très visitée reste légère pour une connexion mobile (JS compressé chargé à l'ouverture).
  for (const route of BUDGET_PAGES) {
    const budgetCtx = await browser.newContext();
    const budgetPage = await budgetCtx.newPage();
    const weights = new Map();
    budgetPage.on("response", async (r) => { try { const u = new URL(r.url()); if (u.pathname.endsWith(".js")) weights.set(u.pathname, zlib.gzipSync(await r.body()).length); } catch { /* ignoré */ } });
    await budgetPage.goto(base + route, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    const kb = Math.round([...weights.values()].reduce((sum, n) => sum + n, 0) / 1024);
    check(`Poids : JS chargé à l'ouverture de ${route}`, kb > 0 && kb <= PAGE_BUDGET_KB, `${kb} Ko compressés (budget ${PAGE_BUDGET_KB})`);
    await budgetCtx.close();
  }

  for (const route of pages) {
    const page = await (await browser.newContext()).newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message.slice(0, 120)));
    await page.goto(base + route, { waitUntil: "domcontentloaded", timeout: 60000 }).catch((error) => errors.push(String(error.message).slice(0, 120)));
    await page.waitForTimeout(2500);
    const text = await page.evaluate(() => document.body?.innerText ?? "").catch(() => "");
    const blank = text.trim().length < 150;
    const crashed = /Une erreur est survenue|Something went wrong|Application error/i.test(text);
    check(`Page ${route}`, !errors.length && !blank && !crashed, errors[0] || (blank ? "page blanche" : crashed ? "message d'erreur affiché" : `${text.trim().length} caractères`));
    await page.context().close();
  }
  await browser.close();
}
server.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${failed.length ? `ÉCHEC : ${failed.length} contrôle(s) en échec sur ${results.length}` : `OK : ${results.length} contrôles réussis`}`);
process.exit(failed.length ? 1 : 0);
