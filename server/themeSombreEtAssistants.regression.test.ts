import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("thème sombre : contrastes (mesurés avec axe)", () => {
  const css = read("client/src/index.css");

  it("remappe les fonds pastel et les textes colorés ensemble", () => {
    for (const needle of [
      ".dark .bg-slate-100",
      ".bg-blue-50",
      ".bg-emerald-50",
      ".bg-amber-50",
      ".text-blue-700",
      ".text-emerald-800",
      ".text-amber-800",
      ".text-slate-950",
      "[class*=\"bg-slate-50/\"]",
    ]) {
      expect(css, needle).toContain(needle);
    }
  });

  it("remappe les dégradés clairs (from/via/to) pour ne pas laisser de sections claires sous des textes clairs", () => {
    expect(css).toContain(".dark .from-white");
    expect(css).toContain(".dark .to-slate-50");
    expect(css).toContain("--tw-gradient-from: #0d1b2e !important");
  });

  it("garde le texte foncé sur les fonds dorés/ambre et blanc sur les boutons à fond foncé", () => {
    expect(css).toContain(".bg-amber-400");
    expect(css).toMatch(/\.dark \[data-slot="button"\]:is\(/);
  });

  it("donne aux champs des pages secondaires un fond et un texte adaptés au thème sombre", () => {
    expect(css).toMatch(/\.dark \.secondary-page-surface :is\(input/);
  });

  it("le contrôle post-publication vérifie aussi les contrastes en thème sombre", () => {
    const check = read("scripts/post-publish-check.mjs");
    expect(check).toContain("Accessibilité thème sombre");
    expect(check).toContain('colorScheme: "dark"');
    expect(check).toContain('setItem("theme", "dark")');
  });
});

describe("assistants flottants : zone tactile et clavier", () => {
  it("les boutons d'ouverture ont au moins 44 px (touch-target)", () => {
    expect(read("client/src/components/AiCopilotWidgetEnhanced.tsx")).toMatch(/className="touch-target w-11 h-11/);
    expect(read("client/src/components/SmartFlightAssistant.tsx")).toMatch(/className="touch-target relative/);
  });

  it("la touche Échap referme chaque fenêtre d'assistant", () => {
    for (const file of ["client/src/components/AiCopilotWidgetEnhanced.tsx", "client/src/components/SmartFlightAssistant.tsx"]) {
      const source = read(file);
      expect(source, file).toMatch(/event\.key === ["']Escape["']/);
      expect(source, file).toContain("removeEventListener");
    }
  });
});
