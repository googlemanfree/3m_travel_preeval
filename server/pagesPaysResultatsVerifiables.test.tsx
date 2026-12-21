// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Archive rendue « publiable » pour tester le filtre pays × procédure avec plusieurs pays (Canada, Chine, Lituanie, France…).
vi.mock("@/data/proofPhotos", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/data/proofPhotos")>();
  const published = real.PROOF_PHOTO_ARCHIVE.map((photo, index) => ({ ...photo, obtainedOn: photo.obtainedOn ?? "2026-10-01", consent: photo.consent ?? { proofRef: `TEST-${index}`, date: "2026-09-30" } }));
  return { ...real, PROOF_PHOTOS: published };
});
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

(globalThis as any).React = React;

import ProofGallerySection from "@/components/ProofGallerySection";
import { PROOF_PHOTO_ARCHIVE, PROOF_PHOTOS, filterProofPhotos, proofCountryCounts, proofsForCountries, publishableProofs } from "@/data/proofPhotos";
import { getVerifiedProcedureFee, SCHENGEN_VISITOR_PORTALS, VERIFIED_PROCEDURE_FEES } from "@/data/verifiedProcedureFees";
import { getInstitutionalProcedureSource } from "@/data/institutionalProcedureSources";
import { PUBLIC_DESTINATION_DETAILS } from "@/lib/publicDestinationCatalog";
import { SCHENGEN_C_FEE, SCHENGEN_C_FEE_LABEL } from "@shared/officialFees";
import { SCHENGEN_MEMBERS, isEuSchengenMember, isSchengenMember } from "@shared/schengenMembers";

afterEach(cleanup);
const root = resolve(__dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("preuves par pays", () => {
  it("chaque document de l'archive porte son pays ; les preuves publiées sont les lettres IRCC et le lot de visas masqués du 2026-12-20", () => {
    expect(PROOF_PHOTO_ARCHIVE.every((photo) => Boolean(photo.country))).toBe(true);
    const live = publishableProofs(PROOF_PHOTO_ARCHIVE);
    expect(live.length).toBeGreaterThan(0);
    expect(live.every((photo) => (photo.country === "Canada" && /lettre-passeport-ircc/.test(photo.src)) || /^\/proof-photos\/visa-[a-z0-9-]+\.webp$/.test(photo.src))).toBe(true);
  });

  it("les 4 lettres IRCC à l'authenticité non confirmée restent hors de l'archive", () => {
    for (const day of ["2026-02-17", "2026-02-23", "2026-02-27", "2026-03-01"]) {
      expect(PROOF_PHOTO_ARCHIVE.some((photo) => photo.src.includes(day))).toBe(false);
    }
  });

  it("une fiche pays ne montre que les preuves de ce pays (jamais une lettre IRCC sur une fiche Allemagne ou Australie)", () => {
    expect(proofsForCountries(PROOF_PHOTOS, ["Allemagne"])).toHaveLength(0);
    expect(proofsForCountries(PROOF_PHOTOS, ["Australie"])).toHaveLength(0);
    expect(proofsForCountries(PROOF_PHOTOS, ["canada"]).every((photo) => photo.country === "Canada")).toBe(true);
    expect(proofsForCountries(PROOF_PHOTOS, SCHENGEN_MEMBERS).some((photo) => photo.country === "Canada")).toBe(false);
    expect(proofsForCountries(PROOF_PHOTOS, SCHENGEN_MEMBERS).length).toBeGreaterThan(0);
  });

  it("les effectifs par pays se recoupent et suivent le filtre procédure", () => {
    const counts = proofCountryCounts(PROOF_PHOTOS, "fr");
    expect(counts[0]).toMatchObject({ country: "all", label: "Toutes destinations", count: PROOF_PHOTOS.length });
    expect(counts.slice(1).reduce((total, entry) => total + entry.count, 0)).toBe(PROOF_PHOTOS.length);
    expect(filterProofPhotos(PROOF_PHOTOS, "visas", "Chine").every((photo) => photo.category === "visas" && photo.country === "Chine")).toBe(true);
    expect(proofCountryCounts(PROOF_PHOTOS, "en").map((entry) => entry.label)).toContain("China");
  });

  it("la galerie propose un filtre pays et le combine au filtre procédure", () => {
    render(<ProofGallerySection />);
    const countryGroup = screen.getByTestId("proof-filter-country");
    fireEvent.click(Array.from(countryGroup.querySelectorAll("button")).find((button) => button.textContent?.startsWith("Chine"))!);
    const metas = screen.getAllByTestId("proof-card-meta").map((node) => node.textContent ?? "");
    expect(metas.length).toBeGreaterThan(0);
    expect(metas.every((text) => text.startsWith("Chine"))).toBe(true);
  });

  it("verrouillée sur un pays sans preuve, la galerie ne s'affiche pas", () => {
    const { container } = render(<ProofGallerySection lockFilter hideWhenEmpty countries={["Australie"]} />);
    expect(container.innerHTML).toBe("");
  });

  it("les pages Canada, Schengen et fiche pays passent bien un pays à la galerie", () => {
    expect(read("client/src/pages/Canada.tsx")).toMatch(/countries=\{\["Canada"\]\}/);
    expect(read("client/src/pages/Schengen.tsx")).toMatch(/countries=\{SCHENGEN_MEMBERS\}/);
    expect(read("client/src/pages/CountryDetailPage.tsx")).toMatch(/countries=\{\[baseCountry\?\.name \?\? country\.name\]\}/);
  });
});

describe("frais du visa Schengen C sur les fiches visiteur Europe", () => {
  const visitorPages = PUBLIC_DESTINATION_DETAILS.map((detail) => detail.procedure).filter((procedure) => procedure.visaType === "visiteur");

  it("toute fiche visiteur d'un État UE + Schengen affiche le barème UE (90 EUR), jamais une fourchette", () => {
    const covered = visitorPages.filter((procedure) => isEuSchengenMember(procedure.id.replace(/-visiteur$/, "")));
    expect(covered.length).toBeGreaterThanOrEqual(20);
    for (const procedure of covered) {
      const fee = getVerifiedProcedureFee(procedure.id);
      expect(fee?.costLabel, procedure.id).toBe(SCHENGEN_C_FEE_LABEL);
    }
  });

  it("Suisse et Norvège (Schengen hors UE) ne reçoivent pas le barème en euros", () => {
    expect(isSchengenMember("suisse")).toBe(true);
    expect(isEuSchengenMember("suisse")).toBe(false);
    expect(getVerifiedProcedureFee("suisse-visiteur")).toBeUndefined();
    expect(getVerifiedProcedureFee("norvege-visiteur")).toBeUndefined();
  });

  it("aucun délai n'est inventé pour les pays sans relevé propre", () => {
    const fee = getVerifiedProcedureFee("croatie-visiteur");
    expect(fee?.scope).toBe("schengen-c");
    expect(fee?.delayLabel).not.toMatch(/\d/);
    expect(fee?.note).toMatch(/non revérifié/);
  });

  it("les relevés propres (France, Allemagne, Luxembourg) restent prioritaires", () => {
    for (const id of ["france-visiteur", "allemagne-visiteur", "luxembourg-visiteur"]) {
      expect(getVerifiedProcedureFee(id)).toBe(VERIFIED_PROCEDURE_FEES[id]);
    }
  });

  it("chaque portail court séjour est la copie exacte de la source institutionnelle de la fiche", () => {
    for (const [id, url] of Object.entries(SCHENGEN_VISITOR_PORTALS)) {
      expect(getInstitutionalProcedureSource(id)?.officialUrl, id).toBe(url);
    }
    // Italie, Espagne, Malte : source enregistrée = séjour long, on renvoie vers la source du barème.
    for (const id of ["italie-visiteur", "espagne-visiteur", "malte-visiteur"]) {
      expect(getVerifiedProcedureFee(id)?.officialUrl).toBe(SCHENGEN_C_FEE.sourceUrl);
    }
  });
});
