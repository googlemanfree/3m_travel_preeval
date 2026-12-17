#!/usr/bin/env node
/**
 * Instantanés de texte pour le HTML initial (lu par les robots qui n'exécutent pas JavaScript :
 * robots d'IA, aperçus de liens, certains moteurs de recherche).
 *
 *   npm run build && node scripts/make-prerender-snapshots.mjs           # écrit server/prerenderSnapshots.generated.ts
 *   node scripts/make-prerender-snapshots.mjs --check                    # compare avec le fichier versionné (échec si périmé)
 *
 * Le texte vient de la page réellement affichée (dist/public, API simulée vide) : rien n'est réécrit à la main.
 * Les pages juridiques et celles dont le contenu vient de la base sont exclues (voir prerender-snapshot-paths.json).
 */
import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "dist", "public");
const OUT = path.join(root, "server", "prerenderSnapshots.generated.ts");
const config = JSON.parse(readFileSync(path.join(root, "scripts", "prerender-snapshot-paths.json"), "utf8"));
const check = process.argv.includes("--check");
const MAX_CHARS = 14000;
const require = createRequire(path.join(root, "package.json"));
const { chromium } = (() => {
  try { return require("playwright"); }
  catch { return require("@playwright/test"); }
})();

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  const url = req.url.split("?")[0];
  if (url.startsWith("/api/")) { res.writeHead(200, { "content-type": "application/json" }); return res.end(url.includes("trpc") ? "[]" : "{}"); }
  let file = path.join(dist, url);
  if (!existsSync(file) || !file.startsWith(dist) || !file.includes(".")) file = path.join(dist, "index.html");
  res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
  res.end(readFileSync(file));
}).listen(0);
const port = server.address().port;

/** Exécuté dans la page : retourne le contenu visible en HTML minimal (titres, paragraphes, listes, liens). */
function extract() {
  const SKIP_TAGS = new Set(["NAV", "HEADER", "FOOTER", "SCRIPT", "STYLE", "SVG", "BUTTON", "INPUT", "SELECT", "TEXTAREA", "IFRAME", "NOSCRIPT", "FORM", "OPTION", "LABEL"]);
  const BLOCKS = "h1,h2,h3,h4,summary,p,li,dt,dd,blockquote,td,th,figcaption";
  // Les questions des foires aux questions sont des boutons dans un titre : on les garde ; les autres boutons sont ignorés.
  const skippable = (el) => { const tag = el.tagName.toUpperCase(); return SKIP_TAGS.has(tag) && tag !== "LABEL" && !(tag === "BUTTON" && el.closest("h1,h2,h3,h4")); };
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const hiddenOk = (el) => Boolean(el.closest('[data-slot="accordion-item"], [data-slot="accordion-content"]'));
  const isHidden = (el) => {
    if (el.closest('[aria-hidden="true"], [role="dialog"], [data-sonner-toaster], .seo-prerender, [data-cookie-banner]')) return true;
    if (hiddenOk(el)) return false;
    const style = getComputedStyle(el);
    return style.display === "none" || style.visibility === "hidden";
  };
  const blockedLink = (href) => /^(https?:)?\/\/(wa\.me|api\.whatsapp\.com|www\.facebook\.com\/sharer)/i.test(href) || /^(mailto|tel|javascript):/i.test(href);
  const inline = (node) => {
    let out = "";
    for (const child of node.childNodes) {
      if (child.nodeType === 3) out += esc(child.textContent);
      else if (child.nodeType === 1) {
        const el = child;
        if (skippable(el)) continue;
        if (isHidden(el)) continue;
        if (el.tagName === "A") {
          const href = el.getAttribute("href") || "";
          const text = inline(el).replace(/\s+/g, " ").trim();
          if (text && /^(\/(?!\/)|https:\/\/)/.test(href) && !blockedLink(href) && !el.closest("button")) out += `<a href="${esc(href.split("#")[0] || "/")}">${text}</a>`;
          else out += text;
        } else out += inline(el);
      }
    }
    return out;
  };
  const rootEl = document.querySelector("#contenu-principal") || document.querySelector("#root");
  const items = [];
  const seen = new Set();
  for (const el of rootEl.querySelectorAll(BLOCKS + ", a")) {
    if (el.parentElement && skippable(el.parentElement)) continue;
    let skip = false;
    for (let a = el; a && a !== rootEl; a = a.parentElement) {
      if (a !== el && skippable(a)) { skip = true; break; }
    }
    if (skip || isHidden(el)) continue;
    const isAnchor = el.tagName === "A";
    if (isAnchor) {
      if (el.closest(BLOCKS.replace(/a,?/, ""))) continue; // déjà rendu à l'intérieur d'un bloc
    } else if (/^(LI|BLOCKQUOTE|TD|TH|DD)$/.test(el.tagName) && el.querySelector(BLOCKS)) continue; // ses enfants sont traités
    const html = inline(el).replace(/\s+/g, " ").trim();
    const textLength = html.replace(/<[^>]+>/g, "").trim().length;
    if (textLength < 3) continue;
    const tag = isAnchor ? "p" : el.tagName.toLowerCase();
    const key = tag + html;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ tag, html });
  }
  return items;
}

function render(items) {
  let html = "";
  let list = false;
  const closeList = () => { if (list) { html += "</ul>"; list = false; } };
  for (const { tag, html: inner } of items) {
    if (tag === "h1") continue; // le h1 est déjà fourni par le HTML initial
    // La limite vaut aussi dans une liste : sinon une longue liste qui suit juste la limite passe entière.
    if (tag === "li") { if (!list) { html += "<ul>"; list = true; } html += `<li>${inner}</li>`; if (html.length > MAX_CHARS) break; continue; }
    closeList();
    const mapped = { h2: "h2", h3: "h3", h4: "h4", summary: "h4", dt: "h4", td: "p", th: "p", dd: "p", blockquote: "p", figcaption: "p" }[tag] || "p";
    html += `<${mapped}>${inner}</${mapped}>`;
    if (html.length > MAX_CHARS) break;
  }
  closeList();
  return html;
}

const words = (html) => html.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
const paths = config.paths.filter((p) => !config.exclude.includes(p));
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
const snapshots = {};
const weak = [];
const apiCalls = {};
const queue = [...paths];
await Promise.all(Array.from({ length: 4 }, async () => {
  const page = await context.newPage();
  while (queue.length) {
    const p = queue.shift();
    const onRequest = (req) => { const m = /\/api\/trpc\/([^?]+)/.exec(req.url()); if (m) (apiCalls[p] = apiCalls[p] || new Set()).add(m[1]); };
    page.on("request", onRequest);
    await page.goto(`http://localhost:${port}${p}`, { waitUntil: "networkidle", timeout: 45000 }).catch(() => {});
    await page.waitForTimeout(1200);
    // Les sections plus bas dans la page ne se montrent qu'en défilant : on parcourt toute la page avant de lire le texte.
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } window.scrollTo(0, 0); });
    await page.waitForTimeout(600);
    page.off("request", onRequest);
    const items = await page.evaluate(extract);
    const html = render(items);
    if (words(html) < 100) weak.push(`${p} (${words(html)} mots)`);
    snapshots[p] = html;
  }
  await page.close();
}));
await browser.close();
server.close();

const sorted = Object.fromEntries(Object.keys(snapshots).sort().map((k) => [k, snapshots[k]]));
const source = `// Fichier GÉNÉRÉ par scripts/make-prerender-snapshots.mjs — ne pas modifier à la main.\n// Texte visible des pages listées dans scripts/prerender-snapshot-paths.json, ajouté au HTML initial (robots sans JavaScript).\nexport const PRERENDER_SNAPSHOTS: Record<string, string> = ${JSON.stringify(sorted, null, 1)};\n`;

const usesApi = Object.entries(apiCalls).filter(([, set]) => set.size).map(([p, set]) => `${p} → ${[...set].join(", ")}`);
if (usesApi.length) console.log(`ℹ pages qui appellent l'API (contenu possiblement dynamique, à vérifier) :\n  ${usesApi.join("\n  ")}`);
if (weak.length) console.log(`⚠ instantanés très courts : ${weak.join(", ")}`);
if (check) {
  const committed = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8").split("= ").slice(1).join("= ").replace(/;\s*$/, "")) : {};
  const sentences = (html) => new Set(html.replace(/<[^>]+>/g, "\n").split(/\n+/).map((s) => s.trim()).filter((s) => s.length > 20));
  const stale = [];
  for (const [p, html] of Object.entries(sorted)) {
    const a = sentences(committed[p] || "");
    const b = sentences(html);
    const shared = [...a].filter((s) => b.has(s)).length;
    const ratio = Math.min(a.size ? shared / a.size : 0, b.size ? shared / b.size : 0);
    if (ratio < 0.85) stale.push(`${p} (${Math.round(ratio * 100)} %)`);
  }
  const missing = Object.keys(committed).filter((p) => !(p in sorted));
  console.log(stale.length || missing.length ? `✘ instantanés périmés : ${[...stale, ...missing.map((p) => `${p} (retiré)`)].join(", ")}\n  → relancer : node scripts/make-prerender-snapshots.mjs` : `✔ ${Object.keys(sorted).length} instantanés à jour`);
  process.exit(stale.length || missing.length ? 1 : 0);
}
writeFileSync(OUT, source);
console.log(`écrit ${path.relative(root, OUT)} : ${Object.keys(sorted).length} pages, ${(source.length / 1024).toFixed(0)} Ko`);
