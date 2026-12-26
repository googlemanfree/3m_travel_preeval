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

describe("série 36 : le logo de l'en-tête a un nom accessible sur téléphone", () => {
  it("le lien d'accueil porte un aria-label, car le texte de la marque est masqué sous 640 px", () => {
    const navbar = read("client/src/components/Navbar.tsx");
    const start = navbar.indexOf('data-testid="navbar-brand-wordmark"');
    const opening = navbar.slice(navbar.lastIndexOf("<a", start), start);
    expect(opening).toContain('aria-label={language === "en" ? "3M TRAVEL AGENCY, home" : "3M TRAVEL AGENCY, accueil"}');
  });
});
