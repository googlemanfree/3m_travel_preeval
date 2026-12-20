import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");
const css = read("client/src/index.css");
const home = read("client/src/pages/Home.tsx");

describe("série 22 : attrait visuel de l'accueil (langage carnet de voyage)", () => {
  it("hiérarchie des boutons : orange = évaluer, bleu nuit = explorer ; plus de bleu vif sur les appels à l'action de l'accueil", () => {
    const services = read("client/src/components/ServicesOverviewSection.tsx");
    const destinations = read("client/src/components/DestinationsShowcaseSection.tsx");
    const faq = read("client/src/components/PublicFAQ.tsx");
    expect(services).not.toMatch(/bg-blue-700|text-blue-700/);
    expect(destinations).not.toMatch(/bg-blue-700/);
    expect(destinations).toMatch(/bg-orange-700[^"]*"\s*>\s*Démarrez votre évaluation gratuite/);
    expect(faq).toContain("bg-orange-700");
    expect(faq).not.toContain("bg-blue-700");
  });

  it("icônes en pastille « tampon » au lieu des carrés bleu clair ou violets", () => {
    expect(read("client/src/components/ServicesOverviewSection.tsx")).toContain('className="stamp-badge"');
    expect(read("client/src/components/QuickActionsSection.tsx")).toContain('className="stamp-badge"');
    expect(read("client/src/components/ServicesOverviewSection.tsx")).not.toMatch(/bg-\[#ede9fe\]|bg-\[#dbeafe\]/);
    expect(css).toContain(".stamp-badge {");
    expect(css).toContain(".dark .stamp-badge {");
  });

  it("formules d'honoraires en billets, sans agrandissement ni halo bleu", () => {
    const pricing = home.slice(home.indexOf("function PricingSection()"));
    expect(pricing).toContain('className={`route-ticket ${plan.highlight ? "formula-ticket--featured" : ""}`}');
    expect(pricing).not.toMatch(/md:scale-|shadow-blue-200|#2563eb/);
    expect(css).toContain(".formula-ticket--featured {");
  });

  it("deux cartes voisines ne montrent plus la même photo (mobilité = Canada, voyage = autre destination)", () => {
    const visuals = read("client/src/data/premiumVisuals.ts");
    expect(visuals).toContain('mobilite: "canada"');
    expect(visuals).toContain('travel: "emirats"');
  });

  it("l'annuaire des 196 pays est replié sous un fondu sur ordinateur, avec un bouton pour l'ouvrir ; les liens restent dans la page", () => {
    const destinations = read("client/src/components/DestinationsShowcaseSection.tsx");
    expect(destinations).toContain('"world-directory-folded"');
    expect(destinations).toContain('data-testid="world-destinations-toggle-desktop"');
    expect(css).toMatch(/\.world-directory-folded \{\n\s+max-height: 17rem;/);
  });
});

describe("série 22 : fiches pays", () => {
  it("en-tête et photo principale en mosaïque d'une rangée (plus deux grandes photos empilées)", () => {
    const sheet = read("client/src/components/DestinationVisualSheet.tsx");
    expect(sheet).toContain("const mosaic = showGallery && sheet.gallery.length >= 2;");
    expect(sheet).toContain("lead={hero}");
    expect(read("client/src/components/CountryPhotoGallery.tsx")).toContain('data-testid="country-photo-mosaic"');
    expect(css).toContain(".photo-mosaic {");
  });

  it("le bouton de source officielle passe à la ligne au lieu de déborder de la colonne", () => {
    expect(read("client/src/pages/CountryDetailPage.tsx")).toContain("h-auto min-h-10 w-full justify-start whitespace-normal");
  });
});
