import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const css = readFileSync(resolve(__dirname, "../client/src/index.css"), "utf8");
const bloc = css.slice(css.indexOf("/* Série 30"));

/** Luminance relative WCAG d'une couleur #rrggbb. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrasteSurBlanc = (hex: string) => 1.05 / (luminance(hex) + 0.05);

describe("Série 30 : texte blanc sur vert lisible", () => {
  it("le vert de Tailwind 600 est bien sous le seuil AA (raison d'être de la règle)", () => {
    expect(contrasteSurBlanc("#00a63e")).toBeLessThan(4.5);
  });

  it("le vert de remplacement atteint 4,5:1 avec du texte blanc", () => {
    expect(bloc).toMatch(/\[data-slot="button"\]\.bg-green-600/);
    expect(bloc).toMatch(/background-color:\s*#15803d/);
    expect(contrasteSurBlanc("#15803d")).toBeGreaterThanOrEqual(4.5);
  });

  it("le survol reste plus foncé que le repos et lisible", () => {
    expect(bloc).toMatch(/:hover[^{]*\{\s*background-color:\s*#166534/);
    expect(contrasteSurBlanc("#166534")).toBeGreaterThan(contrasteSurBlanc("#15803d"));
  });

  it("les barres de progression (sans texte) ne sont pas recolorées", () => {
    expect(bloc).not.toMatch(/(^|\n)\s*\.bg-green-600\s*[,{]/);
    expect(bloc).not.toMatch(/div\.bg-green-600/);
  });

  it("les tableaux défilants du guide et des fiches formation sont atteignables au clavier", () => {
    const sources = [
      "../client/src/components/CandidateGuideDocument.tsx",
      "../client/src/pages/ProcedureAllemagneFormation.tsx",
      "../client/src/pages/ProcedureAutricheSuisseFormation.tsx",
    ].map((f) => readFileSync(resolve(__dirname, f), "utf8"));
    for (const src of sources) {
      const wrappers = src.match(/<div[^>]*overflow-x-auto rounded-xl border border-slate-200[^>]*>|<div\s[^>]*overflow-x-auto rounded-xl border border-slate-200[\s\S]*?>/g) ?? [];
      expect(wrappers.length).toBeGreaterThan(0);
      for (const w of wrappers) {
        expect(w).toContain("tabIndex={0}");
        expect(w).toContain('role="region"');
        expect(w).toMatch(/aria-label(ledby)?=/);
      }
    }
  });
});
