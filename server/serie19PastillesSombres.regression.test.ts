import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync("client/src/index.css", "utf8");
const check = readFileSync("scripts/post-publish-check.mjs", "utf8");

describe("pastilles pleines lisibles en thème sombre", () => {
  it("les pastilles à fond vert clair (ex. « Sur éligibilité ») gardent un texte foncé", () => {
    expect(css).toContain(".dark :is(.bg-emerald-300, .bg-emerald-400, .bg-green-300, .bg-green-400, .bg-teal-300, .bg-teal-400):is(.text-emerald-900");
    expect(css).toMatch(/\.text-teal-900\) \{\n  color: #022c22 !important;/);
  });
  it("les pastilles à fond jaune, ambre ou orange clair gardent un texte foncé", () => {
    expect(css).toContain(".dark :is(.bg-amber-300, .bg-amber-400, .bg-yellow-300, .bg-yellow-400, .bg-orange-300, .bg-orange-400):is(.text-amber-900");
    expect(css).toMatch(/\.text-orange-900\) \{\n  color: #451a03 !important;/);
  });
  it("le badge « Sur éligibilité » de l'accueil reste lisible : depuis la série 22, pastille foncée à texte clair dans les deux thèmes", () => {
    const home = readFileSync("client/src/pages/Home.tsx", "utf8");
    expect(home).toContain('badgeBg: "border border-emerald-100/60 bg-[#14532d] text-emerald-50"');
    expect(home).not.toContain('badgeBg: "bg-emerald-400 text-emerald-900"');
  });
});

describe("contrôle après publication : pages anglaises du plan du site", () => {
  it("suit l'interrupteur de validation de la direction au lieu d'une règle figée", () => {
    expect(check).toContain('import { readFileSync } from "node:fs";');
    expect(check).toContain("EN_COMMERCIAL_PAGES_VALIDATED");
    expect(check).toContain("pages anglaises validées : ${enCommercialInSitemap}/3 présentes dans le plan");
    expect(check).toContain('if (!enValidated && enCommercialInSitemap > 0) problems.push("page anglaise en relecture présente dans le plan");');
  });
});
