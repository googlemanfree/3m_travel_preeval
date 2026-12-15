import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync("client/src/index.css", "utf8");
const home = readFileSync("client/src/pages/Home.tsx", "utf8");
const check = readFileSync("scripts/post-publish-check.mjs", "utf8");

describe("identité 3M : variantes sombres des fonds et textes écrits en dur", () => {
  it("le papier ivoire, la page secondaire et la surface blanche ont un fond sombre en thème sombre", () => {
    expect(css).toMatch(/\.dark \.secondary-page-surface,\n\.dark \.premium-page-shell,\n\.dark \.bg-3m-paper \{\n  background: var\(--background, #071426\);/);
    expect(css).toMatch(/\.dark \.premium-surface \{\n  background: #0d1b2e;/);
  });
  it("les titres, chapôs, textes courants et surtitres de l'identité sont clairs en thème sombre", () => {
    expect(css).toContain(".dark .premium-section-title { color: #f1f5f9; }");
    expect(css).toContain(".dark .premium-section-lead { color: #cbd5e1; }");
    expect(css).toContain(".dark .premium-copy { color: #cbd5e1; }");
    expect(css).toContain(".dark .section-eyebrow { color: #93c5fd; }");
  });
  it("les textes 950, les couleurs arbitraires, les variantes à opacité et les bandes blanches translucides sont couverts", () => {
    expect(css).toContain(".dark :is(.text-emerald-950, .text-green-950, .text-teal-950) { color: #a7f3d0; }");
    expect(css).toContain(".dark :is(.text-amber-950, .text-yellow-950, .text-orange-950) { color: #fde68a; }");
    expect(css).toContain('[class*="text-[#2563eb]" i]');
    expect(css).toContain('[class*="text-[#0f6b46]" i]');
    expect(css).toContain('[class*="text-indigo-900/"]');
    expect(css).toContain('.dark section[class*="bg-white/"] { background-color: rgba(13, 27, 46, 0.55); }');
  });
  it("le sous-titre de la carte « Paiement Différé » reste lisible sur son fond vert (texte clair, plus de emerald-300)", () => {
    expect(home).toContain('textAccent: "text-emerald-100"');
    expect(home).not.toContain('textAccent: "text-emerald-300"');
  });
});

describe("contrôle après publication : mesure des contrastes", () => {
  it("attend la fin des animations finies avant de mesurer (les fondus d'entrée faussaient la mesure)", () => {
    expect(check).toContain("const settle = async (page)");
    expect(check).toContain("iterations !== Infinity");
    expect(check).not.toContain("await page.waitForTimeout(900);");
  });
});

describe("langage « carnet de voyage » : variantes sombres", () => {
  it("repères de section, billets, tampons, perforations et bouton Copier ont leur variante sombre", () => {
    expect(css).toContain(".dark .section-kicker { color: #efd38a; }");
    expect(css).toContain(".dark .section-kicker > [data-kicker-no] { color: #f1f5f9; }");
    expect(css).toContain(".dark .route-ticket { background: #0d1b2e;");
    expect(css).toContain(".dark .proof-stamp { color: #fdba74;");
    expect(css).toContain(".dark .copy-chip { background: #0d1b2e;");
    expect(css).toContain('.dark [class*="text-[#0a2b5c]" i] { color: #bfdbfe; }');
    expect(css).toContain('.dark [class*="text-[#8a5a12]" i] { color: #efd38a; }');
  });
});
