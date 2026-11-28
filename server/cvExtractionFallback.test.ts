import { describe, expect, it } from "vitest";
import { canonicalEducationLevel, canonicalExperience, canonicalLanguageLevel, extractCVFieldsHeuristic, mergeCvFields } from "./cvExtractionFallback";

const CV = `ARNOLD DJAMBONG
Étudiant en gestion
FORMATION
Licence professionnelle en Gestion des entreprises – Université de Douala, 2023
Baccalauréat série G2 – 2019
LANGUES
Français : courant (C1)
Anglais : intermédiaire (B1)
TEF Canada 2024, IELTS en préparation
Plus de 3 ans d'expérience en vente.`;

describe("lecture de secours du CV", () => {
  it("lit diplôme, année, domaine, langues et tests écrits dans le CV", () => {
    const fields = extractCVFieldsHeuristic(CV);
    expect(fields.educationLevel).toBe("licence");
    expect(fields.graduationYear).toBe("2023");
    expect(fields.fieldOfStudy).toMatch(/Gestion des entreprises/i);
    expect(fields.frenchLevel).toBe("c1_c2");
    expect(fields.englishLevel).toBe("b1");
    expect(fields.languageTestsTaken).toContain("TEF CANADA");
    expect(fields.employmentStatus).toBe("etudiant");
  });

  it("ne devine rien : un CV sans mot clé donne un résultat vide", () => {
    expect(extractCVFieldsHeuristic("Curriculum vitae\nContact : 679656668")).toEqual({});
  });

  it("accepte les variantes d'écriture d'une réponse IA au lieu de les jeter", () => {
    expect(canonicalEducationLevel("Licence")).toBe("licence");
    expect(canonicalEducationLevel("Bac+5")).toBe("master");
    expect(canonicalLanguageLevel("C1")).toBe("c1_c2");
    expect(canonicalLanguageLevel("Intermédiaire")).toBe("b1");
    expect(canonicalExperience("5-10 ans")).toBe("5-10");
    expect(canonicalExperience("12 ans")).toBe("10+");
  });

  it("l'IA prime, le texte lu complète", () => {
    expect(mergeCvFields({ educationLevel: "master" }, { educationLevel: "licence", frenchLevel: "b2" })).toEqual({ educationLevel: "master", frenchLevel: "b2" });
  });
});
