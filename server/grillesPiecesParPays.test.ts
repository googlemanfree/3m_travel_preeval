import { describe, expect, it } from "vitest";
import { summarizeCountryProcedureChecklist } from "../shared/countryProcedureChecklist";
import { COUNTRY_GRIDS, gridLinesFor, gridsForDestination } from "../shared/countryDocumentGrids";
import { OFFICIAL_SOURCE_CATALOG } from "../shared/officialSourceCatalog";

const lines = (destination: string, procedure: string) => summarizeCountryProcedureChecklist({ destination, procedureType: procedure, documents: [] }).lines;
const types = (destination: string, procedure: string) => lines(destination, procedure).map((line) => line.documentType);

describe("grilles de pièces par pays : plus seulement passeport, photo et domicile", () => {
  it("Royaume-Uni : CAS pour les études, certificat de parrainage pour le travail", () => {
    expect(types("Royaume-Uni", "Visa d'études")).toEqual(expect.arrayContaining(["CAS (Confirmation of Acceptance for Studies)", "Test de tuberculose"]));
    expect(types("Royaume-Uni", "Travail")).toContain("Certificate of Sponsorship");
    expect(types("Royaume-Uni", "Visa d'études")).not.toContain("Justificatif de domicile");
  });

  it("États-Unis : I-20 et SEVIS pour les études, DS-160 pour une visite", () => {
    expect(types("États-Unis", "Visa d'études")).toEqual(expect.arrayContaining(["Formulaire I-20", "Reçu SEVIS I-901", "Confirmation DS-160"]));
    expect(types("États-Unis", "Visiteur")).toContain("Confirmation DS-160");
    expect(types("États-Unis", "Visiteur")).not.toContain("Reçu SEVIS I-901");
  });

  it("espace Schengen : assurance, hébergement et réservation pour une visite ; pas pour un pays hors Schengen", () => {
    for (const country of ["Pologne", "Danemark", "Autriche", "Espagne", "Portugal"]) expect(types(country, "Visiteur"), country).toContain("Assurance voyage Schengen");
    for (const country of ["Irlande", "Royaume-Uni", "États-Unis", "Kenya", "Australie"]) expect(types(country, "Visiteur").join("|"), country).not.toMatch(/Schengen/);
    // Un pays qui avait déjà « Assurance voyage » (Italie) n'a pas de doublon.
    expect(types("Italie", "Visiteur").filter((name) => /Assurance voyage/.test(name))).toHaveLength(1);
  });

  it("chaque pièce de grille cite la source officielle du pays et reste à confirmer", () => {
    for (const grid of COUNTRY_GRIDS) {
      expect((OFFICIAL_SOURCE_CATALOG as Record<string, unknown>)[grid.sourceKey], `source ${grid.sourceKey}`).toBeTruthy();
    }
    const sample = gridLinesFor("Pologne", "Travail");
    expect(sample.length).toBeGreaterThan(0);
    for (const line of sample) expect(line.comment).toMatch(/Source officielle : .+ \(à confirmer avant dépôt\)\./);
  });

  it("aucun mot canadien ni travail dans une grille d'études, de visite ou hors travail", () => {
    for (const grid of COUNTRY_GRIDS) for (const kind of ["etudes", "visiteur"] as const) {
      expect((grid.byKind[kind] ?? []).map((line) => `${line.documentType} ${line.comment}`).join(" "), `${grid.sourceKey}/${kind}`).not.toMatch(/employeur|EIMT|LMIA|CAQ|DLI/i);
    }
    expect(gridsForDestination("Kenya")).toEqual({ country: null, schengen: false });
  });
});
