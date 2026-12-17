import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Série 26 : la carte d'embarquement de l'inscription (série 25) et les étiquettes de prix de Tarifs laissaient des textes sombres
 * sur fond sombre en thème sombre (axe : 14 contrastes sur /tarifs et /register). Les variantes sombres sont posées en fin de feuille.
 */
const css = readFileSync("client/src/index.css", "utf8");
const block = css.slice(css.indexOf("/* Série 26"));

describe("thème sombre : inscription et étiquettes de prix", () => {
  it("éclaircit la devise et la note des étiquettes de prix", () => {
    expect(block).toMatch(/\.dark \.price-tag__currency \{ color: #94a3b8; \}/);
    expect(block).toMatch(/\.dark \.price-tag__note \{ color: #cbd5e1; \}/);
  });

  it("donne un fond et des textes lisibles au bloc des destinations de l'inscription", () => {
    expect(block).toContain("fieldset.border-violet-100 {");
    expect(block).toContain("fieldset.border-violet-100 > legend");
    expect(block).toContain("fieldset.border-violet-100 .text-violet-800");
  });

  it("rend lisibles les choix en boutons radio non sélectionnés et le lien de retour", () => {
    expect(block).toContain('button[role="radio"][aria-checked="false"]');
    expect(block).toContain('a.hover\\:underline[href="/"]');
  });

  it("reste en fin de feuille, après les règles claires de la série 25", () => {
    expect(css.indexOf("/* Série 26")).toBeGreaterThan(css.lastIndexOf(".dark .itinerary > li::before"));
  });
});
