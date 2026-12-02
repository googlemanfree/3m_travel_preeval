import { describe, expect, it } from "vitest";
import { COUNTRY_GRIDS, GRID_LABELS, gridLinesFor } from "../shared/countryDocumentGrids";
import { OFFICIAL_SOURCE_CATALOG } from "../shared/officialSourceCatalog";

describe("listes de pièces du Portugal et de la Pologne (brouillons à relire)", () => {
  const grid = (key: string) => COUNTRY_GRIDS.find((item) => item.sourceKey === key);

  it("chaque grille existe, cite une source officielle du catalogue et n'est pas marquée relue", () => {
    for (const key of ["portugal", "pologne"]) {
      const entry = grid(key);
      expect(entry, key).toBeDefined();
      expect(OFFICIAL_SOURCE_CATALOG[key]?.sources.length, key).toBeGreaterThan(0);
      expect(GRID_LABELS[key], key).toBeTruthy(); // visible dans l'écran de relecture
    }
  });

  it("le travail au Portugal et en Pologne a ses pièces propres, en plus des pièces communes Schengen", () => {
    const portugal = gridLinesFor("Portugal", "Travail").map((line) => line.documentType);
    expect(portugal).toEqual(expect.arrayContaining(["Contrat de travail, promesse de contrat ou déclaration de l'employeur", "Formulaire de visa national et lettre explicative"]));
    const pologne = gridLinesFor("Pologne", "Travail").map((line) => line.documentType);
    expect(pologne).toEqual(expect.arrayContaining(["Permis de travail polonais", "Assurance médicale de voyage"]));
  });

  it("chaque ligne reste « à confirmer » : aucune ne se présente comme certaine ni ne promet un résultat", () => {
    for (const country of ["Portugal", "Pologne"]) for (const line of gridLinesFor(country, "Travail")) {
      expect(line.comment, `${country} · ${line.documentType}`).toMatch(/à confirmer|selon|confirm/i);
      expect(`${line.documentType} ${line.comment}`).not.toMatch(/garanti|assuré|vous obtiendrez|sera accordé/i);
    }
  });

  it("les procédures non relevées (études, visite) gardent les pièces communes, sans pièce inventée", () => {
    for (const country of ["Portugal", "Pologne"]) {
      const study = gridLinesFor(country, "Visa d'études").map((line) => line.documentType);
      expect(study).toContain("Lettre d'admission");
      expect(study.some((name) => /permis de travail|contrat de travail/i.test(name))).toBe(false);
    }
  });
});
