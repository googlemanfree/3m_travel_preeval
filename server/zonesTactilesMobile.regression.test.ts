import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "..", "client", "src", "index.css"), "utf8");

describe("téléphone : zones tactiles d'au moins 24 px (WCAG 2.2, critère 2.5.8)", () => {
  it("la règle ne s'applique qu'au téléphone, au contenu des pages, et ne touche pas aux éléments déjà dimensionnés", () => {
    const start = css.indexOf("@media (max-width: 767px) {\n  :is(.app-content, footer) :is(a, button, summary)");
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start, css.indexOf("\n}\n", start) + 3);
    expect(block).toContain("min-height: 1.5rem");
    expect(block).toContain(':not([class*="min-h-"])');
    expect(block).toContain(":not(.touch-target)");
    expect(block).toContain(':not([class*="absolute"])');
    // Aucun remplissage ajouté : l'apparence des cartes et des boutons ne change pas.
    expect(block).not.toMatch(/padding/);
  });
});
