import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { composePublicPrerender, getIndexablePublicPaths } from "./publicPrerender";

const root = resolve(__dirname, "..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const template = '<!doctype html><html lang="fr"><head><title>x</title><meta name="description" content="y" /><link rel="canonical" href="https://www.3mtravelagency.com/" /></head><body><div id="root"></div></body></html>';

function jpegSize(file: string) {
  const b = readFileSync(resolve(root, file));
  expect(b[0]).toBe(0xff);
  expect(b[1]).toBe(0xd8);
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i += 1; continue; }
    const marker = b[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw new Error("dimensions JPEG introuvables");
}

describe("aperçus de partage (WhatsApp, Facebook, LinkedIn)", () => {
  it("l'image par défaut est un vrai JPEG 1200×630, léger", () => {
    const file = "client/public/partage/3m-partage-1200x630.jpg";
    expect(jpegSize(file)).toEqual({ w: 1200, h: 630 });
    expect(statSync(resolve(root, file)).size).toBeLessThan(150 * 1024);
  });

  it("aucune page indexable n'annonce une image SVG ou la route dynamique /api/og", () => {
    const paths = getIndexablePublicPaths();
    expect(paths.length).toBeGreaterThan(100);
    for (const path of paths) {
      const html = composePublicPrerender(template, path).html;
      const image = html.match(/property="og:image" content="([^"]*)"/)?.[1] ?? "";
      expect(image, path).toMatch(/\.(jpe?g|png)$/i);
      expect(image, path).not.toContain("/api/og");
      expect(html.match(/name="twitter:image" content="([^"]*)"/)?.[1], path).toBe(image);
      expect(html, path).toContain('<meta property="og:image:type" content="image/jpeg" />');
    }
  });

  it("l'accueil, le contact et le blog utilisent l'image par défaut avec ses vraies dimensions", () => {
    for (const path of ["/", "/contact", "/blog"]) {
      const html = composePublicPrerender(template, path).html;
      expect(html, path).toContain('property="og:image" content="https://www.3mtravelagency.com/partage/3m-partage-1200x630.jpg"');
      expect(html, path).toContain('<meta property="og:image:width" content="1200" />');
      expect(html, path).toContain('<meta property="og:image:height" content="630" />');
    }
  });

  it("les photos de pays n'annoncent plus de fausses dimensions", () => {
    const html = composePublicPrerender(template, "/canada").html;
    expect(html).toContain("/photos-canada/");
    expect(html).not.toContain('og:image:width" content="1200"');
  });

  it("le générateur est versionné et la route SVG historique est conservée", () => {
    expect(read("scripts/make-og-image.mjs")).toContain("3m-partage-1200x630.jpg");
    expect(read("server/_core/vite.ts")).toContain('app.get("/api/og"');
  });
});

describe("polices hébergées par le site", () => {
  const html = read("client/index.html");
  const css = read("client/src/index.css");

  it("plus aucune requête vers Google Fonts", () => {
    expect(html).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
    expect(css).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
  });

  it("@font-face Manrope et Sora avec font-display: swap, fichiers présents et légers", () => {
    for (const file of ["manrope-latin", "manrope-latin-ext", "sora-latin", "sora-latin-ext", "fraunces-latin", "fraunces-latin-ext"]) {
      expect(css).toContain(`/polices/${file}.woff2`);
      const size = statSync(resolve(root, `client/public/polices/${file}.woff2`)).size;
      expect(size, file).toBeGreaterThan(5_000);
      expect(size, file).toBeLessThan(40 * 1024);
      expect(readFileSync(resolve(root, `client/public/polices/${file}.woff2`)).subarray(0, 4).toString()).toBe("wOF2");
    }
    expect((css.match(/font-display: swap/g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect(css).toMatch(/font-family: "Manrope"[^}]*font-weight: 400 800/);
    expect(css).toMatch(/font-family: "Sora"[^}]*font-weight: 600 800/);
    expect(css).toMatch(/font-family: "Fraunces"[^}]*font-weight: 400 700/);
  });

  it("précharge seulement les variantes latin, avec crossorigin", () => {
    expect(html).toMatch(/<link rel="preload" as="font" type="font\/woff2" href="\/polices\/manrope-latin\.woff2" crossorigin \/>/);
    expect(html).toMatch(/<link rel="preload" as="font" type="font\/woff2" href="\/polices\/fraunces-latin\.woff2" crossorigin \/>/);
    expect(html).not.toContain("latin-ext.woff2\" crossorigin");
  });
});

describe("images du héros servies directement", () => {
  it("l'accueil ne passe plus par la redirection /manus-storage pour le héros", () => {
    const html = read("client/index.html");
    const hero = read("client/src/components/HeroSectionVIP.tsx");
    for (const file of ["3m-hero-real-woman-man_f9790b0e.webp", "3m-hero-duo-portrait-mobile_f0342cfc.webp"]) {
      expect(html).toContain(`/photos-accueil/${file}`);
      expect(hero).toContain(`/photos-accueil/${file}`);
      expect(html).not.toContain(`/manus-storage/${file}`);
      expect(hero).not.toContain(`/manus-storage/${file}`);
      const bytes = readFileSync(resolve(root, `client/public/photos-accueil/${file}`));
      expect(bytes.subarray(0, 4).toString()).toBe("RIFF");
      expect(bytes.subarray(8, 12).toString()).toBe("WEBP");
      expect(bytes.length).toBeLessThan(100 * 1024);
    }
  });
});

describe("lien d'évitement", () => {
  it("le premier élément de l'application mène à la zone de contenu, visible au focus", () => {
    const app = read("client/src/App.tsx");
    const skip = read("client/src/components/SkipToContent.tsx");
    expect(app.indexOf("<SkipToContent />")).toBeGreaterThan(0);
    expect(app.indexOf("<SkipToContent />")).toBeLessThan(app.indexOf("<CookieConsent />"));
    expect(app).toContain("id={MAIN_CONTENT_ID}");
    expect(app).toContain("tabIndex={-1}");
    expect(skip).toContain("Aller au contenu principal");
    expect(skip).toContain("Skip to main content");
    expect(skip).toContain("sr-only focus:not-sr-only");
    expect(skip).toContain('MAIN_CONTENT_ID = "contenu-principal"');
  });
});

describe("contrôle après publication", () => {
  it("vérifie services tiers, ressources directes et image de partage", () => {
    const script = read("scripts/post-publish-check.mjs");
    expect(script).toContain("Aucun service tiers du site avant consentement");
    expect(script).toContain("manus-analytics");
    expect(script).toContain("/photos-accueil/3m-hero-real-woman-man_f9790b0e.webp");
    expect(script).toContain("Image de partage en JPEG/PNG");
  });
});
