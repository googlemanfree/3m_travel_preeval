import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("vitesse : sections du bas de la page d'accueil chargées après le premier affichage", () => {
  const home = read("client/src/pages/Home.tsx");

  it("les sections lourdes ne sont plus importées en tête de page", () => {
    // La FAQ vols a quitté l’accueil (elle reste sur /flights).
    for (const name of ["SimpleMultiProjectForm", "EvaluationFormModal", "ProofGallerySection", "ApprovedReviewsSection"]) {
      expect(home, name).not.toMatch(new RegExp(`^import .*\\b${name}\\b.* from`, "m"));
      expect(home, name).toMatch(new RegExp(`const ${name} = lazyWithTimeout`));
    }
  });

  it("chacune est dans une section protégée qui réserve sa hauteur et ne vide jamais la page", () => {
    expect(home).toMatch(/<DeferredSection minHeight=\{460\} minHeightMobile=\{490\} label="Chargement du formulaire"><SimpleMultiProjectForm \/><\/DeferredSection>/);
    const section = read("client/src/components/DeferredSection.tsx");
    expect(section).toMatch(/getDerivedStateFromError/);
    expect(section).toMatch(/this\.state\.failed \? null/);
    expect(section).toMatch(/minHeight/);
  });

  it("les pages publiques critiques restent préchargées avant le premier rendu (hors du lot d'entrée)", () => {
    const app = read("client/src/App.tsx");
    for (const page of ["Flights", "Contact", "About", "VerifyEmailLink"]) {
      expect(app).toContain(`const ${page} = lazyRoutePage(() => import("./pages/${page}"));`);
      expect(app).toMatch(new RegExp(`\\["[^"]+", ${page}\\]`));
    }
  });
});
