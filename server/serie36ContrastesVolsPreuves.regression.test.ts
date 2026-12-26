import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("série 36 : panneaux crème en thème sombre et lien « Nos preuves » tactile", () => {
  it("les panneaux crème posés en dur prennent la surface sombre en thème sombre", () => {
    const css = read("client/src/index.css");
    const block = css.slice(css.indexOf("/* Série 36"));
    expect(block).toContain(".dark .bg-\\[\\#fffdf8\\]");
    expect(block).toContain(".dark .bg-\\[\\#f7f1e3\\]");
    expect(block).toContain("rgba(13, 27, 46, 0.9) !important");
  });

  it("la recherche hôtelière utilise bien ces fonds (la règle les couvre)", () => {
    expect(read("client/src/components/JinkoHotelSearchPanel.tsx")).toContain("bg-[#fffdf8]");
    expect(read("client/src/components/ThreeMBookingExperience.tsx")).toContain("bg-[#f7f1e3]");
  });

  it("le lien « Voir toutes nos preuves » a une zone tactile d'au moins 44 px de haut", () => {
    const source = read("client/src/components/ProofGallerySection.tsx");
    const link = source.slice(source.indexOf('data-testid="proof-all-link"') - 160, source.indexOf('data-testid="proof-all-link"'));
    expect(link).toContain("inline-flex min-h-11 items-center");
  });
});
