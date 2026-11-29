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

describe("grilles de pièces : pays suivants (Allemagne, France, Italie, Australie, Nouvelle-Zélande, Qatar, Türkiye, Maroc)", () => {
  it("études : pièces propres au pays, sans pièces de travail", () => {
    expect(types("Allemagne", "Visa d'études")).toEqual(expect.arrayContaining(["Compte bloqué (Sperrkonto)", "Lettre d'admission universitaire"]));
    expect(types("France", "Visa d'études")).toContain("Dossier Études en France (Campus France)");
    expect(types("Italie", "Visa d'études")).toContain("Pré-inscription Universitaly");
    expect(types("Australie", "Visa d'études")).toEqual(expect.arrayContaining(["Confirmation d'inscription (CoE)", "Assurance santé étudiant (OSHC)"]));
    expect(types("Nouvelle-Zélande", "Visa d'études")).toContain("Offre de place (Offer of Place)");
    expect(types("France", "Visa d'études").join("|")).not.toMatch(/Autorisation de travail|Nulla osta/);
  });

  it("travail : autorisation par l'entreprise ou évaluation des compétences selon le pays", () => {
    expect(types("Italie", "Travail")).toContain("Nulla osta au travail");
    expect(types("Australie", "Travail")).toContain("Évaluation des compétences");
    expect(types("Allemagne", "Travail")).toContain("Reconnaissance du diplôme");
    expect(types("Qatar", "Travail")).toContain("Offre ou contrat de travail");
  });

  it("famille : acte de mariage et logement (Allemagne, France)", () => {
    expect(types("Allemagne", "Regroupement familial")).toContain("Preuve de logement");
    expect(types("France", "Regroupement familial")).toContain("Acte de mariage ou de filiation");
  });

  it("les pays sans liste propre n'héritent plus du justificatif de domicile", () => {
    for (const country of ["Nouvelle-Zélande", "Qatar", "Türkiye", "Maroc"]) expect(types(country, "Visa d'études").join("|"), country).not.toMatch(/Justificatif de domicile/);
  });

  it("aucun mot canadien dans ces grilles", () => {
    for (const country of ["Allemagne", "France", "Italie", "Australie", "Nouvelle-Zélande", "Qatar", "Türkiye", "Maroc"]) {
      for (const kind of ["Visa d'études", "Travail", "Visiteur"]) expect(types(country, kind).join("|"), `${country}/${kind}`).not.toMatch(/EIMT|LMIA|CAQ|DLI/);
    }
  });
});

describe("reconnaissance du pays : mots entiers uniquement", () => {
  it("l'alias « us » ne capte ni l'Australie ni la Russie", () => {
    for (const country of ["Australie", "Russie", "Autriche"]) expect(types(country, "Visa d'études").join("|"), country).not.toMatch(/I-20|SEVIS|DS-160/);
    expect(gridsForDestination("Australie").country?.sourceKey).toBe("australie");
    expect(gridsForDestination("USA").country?.sourceKey).toBe("etats unis");
    expect(gridsForDestination("États-Unis").country?.sourceKey).toBe("etats unis");
    expect(gridsForDestination("Royaume-Uni").country?.sourceKey).toBe("royaume uni");
  });
});

describe("grilles de pièces : Japon, Corée du Sud, Malaisie, Inde, Afrique du Sud, Chypre, Serbie, Rwanda", () => {
  it("pièces propres à chaque pays", () => {
    expect(types("Japon", "Visa d'études")).toContain("Certificat d'éligibilité (COE)");
    expect(types("Corée du Sud", "Visa d'études")).toContain("Certificat de solde bancaire");
    expect(types("Malaisie", "Visa d'études")).toContain("Lettre d'approbation de visa étudiant");
    expect(types("Inde", "Visiteur")).toContain("Éligibilité à l'e-Visa");
    expect(types("Afrique du Sud", "Travail")).toContain("Évaluation du diplôme");
    expect(types("Chypre", "Visa d'études")).toContain("Certificat médical");
    expect(types("Serbie", "Travail")).toContain("Offre d'emploi");
    expect(types("Rwanda", "Visa d'études")).toContain("Lettre d'admission");
  });
  it("ni justificatif de domicile par défaut ni mot canadien, et « inde » ne capte pas l'Indonésie", () => {
    for (const country of ["Japon", "Corée du Sud", "Malaisie", "Inde", "Afrique du Sud", "Chypre", "Serbie", "Rwanda"]) {
      for (const kind of ["Visa d'études", "Travail", "Visiteur"]) {
        const names = types(country, kind).join("|");
        expect(names, `${country}/${kind}`).not.toMatch(/Justificatif de domicile|EIMT|LMIA|CAQ|DLI/);
      }
    }
    expect(gridsForDestination("Indonésie").country).toBeNull();
    expect(gridsForDestination("Inde").country?.sourceKey).toBe("inde");
  });
});
