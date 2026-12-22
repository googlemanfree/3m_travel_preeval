import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { countUniqueDestinations, formatProcedureCatalogLabel } from "../shared/procedureCatalogStats";
import { PRESENTATION_JOURNEY_STEPS } from "../shared/presentationJourney";

describe("positionnement 3M — dossier hub + traçabilité", () => {
  it("met le corridor recrutement avant les services annexes sur l’accueil", () => {
    const home = readFileSync(path.resolve(import.meta.dirname, "../client/src/pages/Home.tsx"), "utf8");
    const corridorIdx = home.indexOf('data-testid="home-talent-corridor"');
    const proofsIdx = home.indexOf("<ProofGallerySection");
    expect(corridorIdx).toBeGreaterThan(0);
    expect(corridorIdx).toBeGreaterThan(proofsIdx);
    expect(home).toContain("3M prépare et suit — les partenaires recrutent");
    expect(home).toContain('href="/partenaires#home-employer-b2b"');
    expect(home).not.toContain("Voir les 107 procédures");
  });

  it("explique aux employeurs ce qu’ils reçoivent et propose de transmettre un besoin", () => {
    const partners = readFileSync(path.resolve(import.meta.dirname, "../client/src/pages/PartnersHub.tsx"), "utf8");
    expect(partners).toContain('data-testid="home-employer-deliverables"');
    expect(partners).toContain("Ce que vous recevez pour chaque profil");
    expect(partners).toContain("Un CV actualisé.");
    expect(partners).toContain("What you receive for each profile");
    expect(partners).toContain("Submit a recruitment need");
    expect(partners).toContain('data-testid="home-employer-need-cta"');
    expect(partners).toContain("Transmettre un besoin de recrutement");
    expect(partners).toContain("CORRIDOR_ROUTES.employersRegister");
    expect(partners).toContain("examine les profils correspondants avant toute présentation");
  });

  it("expose le parcours de présentation public aligné sur l’admin", () => {
    const partners = readFileSync(path.resolve(import.meta.dirname, "../client/src/pages/PartnersHub.tsx"), "utf8");
    expect(partners).toContain('data-testid="home-presentation-journey"');
    expect(partners).toContain("PRESENTATION_JOURNEY_STEPS");
    expect(PRESENTATION_JOURNEY_STEPS).toHaveLength(5);
    expect(PRESENTATION_JOURNEY_STEPS.map((step) => step.id)).toEqual([
      "criteria",
      "admin_review",
      "send",
      "feedback",
      "procedure",
    ]);
  });

  it("priorise dossier / recrutement dans QuickActions", () => {
    const catalog = readFileSync(path.resolve(import.meta.dirname, "../client/src/data/serviceCatalog.ts"), "utf8");
    const dossier = catalog.indexOf('id: "dossier"');
    const vol = catalog.indexOf('id: "vol"');
    const recrutement = catalog.indexOf('id: "recrutement"');
    expect(dossier).toBeGreaterThan(0);
    expect(recrutement).toBeGreaterThan(dossier);
    expect(vol).toBeGreaterThan(recrutement);
  });

  it("expose la chaîne de traçabilité et la file des besoins dans le pilotage placement admin", () => {
    const pipeline = readFileSync(
      path.resolve(import.meta.dirname, "../client/src/components/AdminPlacementPipeline.tsx"),
      "utf8",
    );
    expect(pipeline).toContain('data-testid="placement-traceability-steps"');
    expect(pipeline).toContain("PRESENTATION_JOURNEY_STEPS");
    expect(PRESENTATION_JOURNEY_STEPS.some((step) => step.short.fr === "Envoi partenaire")).toBe(true);
    expect(PRESENTATION_JOURNEY_STEPS.some((step) => step.short.fr === "Retour / décision")).toBe(true);
    expect(pipeline).toContain("Test décisif : sélectionner un CV consentant");
    expect(pipeline).toContain("Gestion admin des candidatures");
    expect(pipeline).toContain("Aucun profil n’est présenté sans examen préalable");
    expect(pipeline).toContain('data-testid="admin-recruitment-needs-filters"');
    expect(pipeline).toContain("Besoins de recrutement");
  });

  it("affirme le hub dossier dans le hero, sans gonfler le volume de destinations", () => {
    const hero = readFileSync(path.resolve(import.meta.dirname, "../client/src/components/HeroSectionVIP.tsx"), "utf8");
    const showcase = readFileSync(
      path.resolve(import.meta.dirname, "../client/src/components/DestinationsShowcaseSection.tsx"),
      "utf8",
    );
    expect(hero).toContain("INTERNATIONAL_BRAND");
    expect(hero).toContain("slogan");
    expect(hero).toContain("cta.evaluate");
    expect(hero).toContain('data-testid="hero-tagline"');
    expect(showcase).toContain("la qualité se mesure au suivi traçable");
    expect(showcase).not.toContain("23 destinations");
  });

  it("harmonise les compteurs catalogue sans inventer 107", () => {
    expect(formatProcedureCatalogLabel(91)).toContain("91");
    expect(countUniqueDestinations(["canada-travail", "canada-etudes", "luxembourg-travail"])).toBe(2);
  });

  it("sépare les preuves par type de procédure (visas / immigration)", () => {
    const gallery = readFileSync(path.resolve(import.meta.dirname, "../client/src/data/proofPhotos.ts"), "utf8");
    expect(gallery).toContain('"visas"');
    expect(gallery).toContain('"immigration"');
    expect(gallery).toContain('"etudes"');
    expect(gallery).toContain('"placements"');
    expect(gallery).not.toContain('category: "canada"');
    expect(gallery).not.toContain('category: "schengen"');
  });
});
