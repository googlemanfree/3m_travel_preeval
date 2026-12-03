#!/usr/bin/env node
// Génère l'image de partage statique (JPEG 1200x630) utilisée par WhatsApp,
// Facebook, LinkedIn… qui n'affichent PAS les images SVG.
// Usage : node scripts/make-og-image.mjs   (nécessite playwright + chromium)
// Le résultat est versionné : client/public/partage/3m-partage-1200x630.jpg
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = require("playwright");

const logo = readFileSync(resolve(root, "client/public/logo-3m-og-badge.png")).toString("base64");
const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;width:1200px;height:630px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;
background:linear-gradient(135deg,#06152f,#123f80);color:#fff;position:relative}
.c1{position:absolute;left:830px;top:-110px;width:420px;height:420px;border-radius:50%;background:#4ea1ff;opacity:.14}
.c2{position:absolute;left:910px;top:-30px;width:260px;height:260px;border-radius:50%;border:2px solid #9fd0ff;opacity:.45}
.bar{position:absolute;left:96px;top:92px;width:104px;height:8px;border-radius:4px;background:linear-gradient(90deg,#4ea1ff,#9fd0ff)}
.brand{position:absolute;left:96px;top:150px;font-weight:700;font-size:26px;letter-spacing:4px;color:#9fd0ff}
.title{position:absolute;left:96px;top:200px;width:760px;font-weight:700;font-size:64px;line-height:1.12}
.sub{position:absolute;left:96px;top:420px;width:760px;font-size:26px;line-height:1.35;color:#dbe8fb}
.cities{position:absolute;left:96px;top:500px;font-size:22px;color:#bfd4f5}
.legal{position:absolute;left:96px;top:562px;font-size:16px;font-weight:600;color:#cfe0f3}
img{position:absolute;left:930px;top:210px;width:190px;height:190px}
</style><div class="c1"></div><div class="c2"></div><div class="bar"></div>
<div class="brand">3M TRAVEL AGENCY</div>
<div class="title">Mobilité internationale, visas et voyages</div>
<div class="sub">Évaluation · Accompagnement documenté · Sources officielles</div>
<div class="cities">Yaoundé · Ottawa · www.3mtravelagency.com</div>
<div class="legal">3M GROUP SARL · RCCM CM-NSI-01-2026-B13-01038 · NIU M092618996818Q</div>
<img src="data:image/png;base64,${logo}" alt="">`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
const out = resolve(root, "client/public/partage/3m-partage-1200x630.jpg");
const buf = await page.screenshot({ type: "jpeg", quality: 86 });
writeFileSync(out, buf);
await browser.close();
console.log(`écrit ${out} (${(statSync(out).size / 1024).toFixed(0)} Ko)`);
