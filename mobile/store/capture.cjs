/**
 * Captures d'écran pour les fiches App Store / Google Play, prises sur le vrai site au format téléphone.
 *   NODE_PATH=$(npm root -g) node mobile/store/capture.cjs [adresse-du-site] [dossier-de-sortie]
 * Tailles : iPhone 6,9" (1320×2868) et Android (1080×1920). Les écrans qui demandent une connexion (suivi de dossier,
 * documents) se capturent à la main avec le compte de démonstration : voir FICHES_MAGASINS.md.
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const base = (process.argv[2] || "https://www.3mtravelagency.com").replace(/\/$/, "");
const out = process.argv[3] || path.join(__dirname, "captures");
const sizes = [
  { name: "iphone-6.9", width: 440, height: 956, scale: 3 },
  { name: "android", width: 360, height: 640, scale: 3 },
];
const pages = [
  { file: "1-accueil", url: "/" },
  { file: "2-evaluation-gratuite", url: "/#evaluation-multi", keepScroll: true },
  { file: "3-procedures", url: "/procedures" },
  { file: "4-vols", url: "/flights" },
  { file: "5-tarifs", url: "/tarifs" },
];

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const size of sizes) {
    const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale, isMobile: true, hasTouch: true, locale: "fr-FR" });
    await ctx.addInitScript(() => { try { localStorage.setItem("theme", "light"); } catch (e) {} });
    const page = await ctx.newPage();
    for (const item of pages) {
      await page.goto(base + item.url, { waitUntil: "networkidle" });
      // Refuse les cookies pour ne pas masquer l'écran avec le bandeau, puis laisse finir les animations d'entrée.
      const refuse = page.getByRole("button", { name: /^Refuser$/ });
      if (await refuse.count()) await refuse.first().click().catch(() => {});
      await page.waitForTimeout(2500);
      // La bulle « Assistants 3M » masquerait du texte sur la capture.
      await page.addStyleTag({ content: '[aria-label*="Assistant virtuel"], [aria-label*="Assistants 3M"], [aria-label*="Revenir en haut"] { display: none !important; }' });
      // Ferme l'info-bulle des assistants si elle est ouverte, puis masque tout bouton flottant du bas d'écran.
      const understood = page.getByRole("button", { name: /^Compris$/ });
      if (await understood.count()) await understood.first().click().catch(() => {});
      const hideFloating = () => page.evaluate(() => {
        for (const el of Array.from(document.querySelectorAll("body *"))) {
          const style = getComputedStyle(el);
          if (style.position === "fixed" && el.getBoundingClientRect().top > window.innerHeight * 0.5 && !el.closest("header, nav")) el.style.display = "none";
        }
      });
      await hideFloating();
      if (!item.keepScroll) await page.evaluate(() => window.scrollTo(0, 0));
      else {
        // Laisse le formulaire se charger, puis recale l'écran sur lui.
        await page.waitForTimeout(3500);
        await page.evaluate(() => document.getElementById("evaluation-multi")?.scrollIntoView());
        await page.evaluate(() => window.scrollBy(0, 420));
        await page.waitForTimeout(2500);
        await hideFloating();
      }
      const file = path.join(out, `${size.name}-${item.file}.png`);
      await page.screenshot({ path: file });
      console.log(path.relative(process.cwd(), file));
    }
    await ctx.close();
  }
  await browser.close();
})();
