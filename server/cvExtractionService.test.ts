import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeLLM = vi.fn();
vi.mock("./_core/llm", () => ({ invokeLLM: (...args: unknown[]) => invokeLLM(...args) }));

const CV = "Étudiant\nLicence en Gestion des entreprises – Université de Douala, 2023\nFrançais : courant (C1)\nAnglais : B1\nTEF Canada 2024";

describe("extraction du CV : l'IA indisponible ou muette ne donne plus « aucune information »", () => {
  beforeEach(() => { invokeLLM.mockReset(); });

  it("IA en panne : la lecture directe du texte remplit les champs et le signale", async () => {
    invokeLLM.mockRejectedValue(new Error("LLM indisponible"));
    const { extractCVFieldsWithStatus } = await import("./aiEvaluationService");
    const result = await extractCVFieldsWithStatus(CV);
    expect(result.aiAvailable).toBe(false);
    expect(result.fields.educationLevel).toBe("licence");
    expect(result.fields.frenchLevel).toBe("c1_c2");
  });

  it("variantes d'écriture de l'IA (Licence, C1, 5-10 ans) acceptées et complétées par la lecture directe", async () => {
    invokeLLM.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ educationLevel: "Licence", diplomaTitle: null, graduationYear: null, fieldOfStudy: null, employmentStatus: "Étudiant", currentJobTitle: null, yearsOfExperience: "5-10 ans", industrySector: null, mainTasks: null, frenchLevel: "C1", englishLevel: null, languageTestsTaken: null }) } }] });
    const { extractCVFieldsWithStatus } = await import("./aiEvaluationService");
    const result = await extractCVFieldsWithStatus(CV);
    expect(result.aiAvailable).toBe(true);
    expect(result.fields).toMatchObject({ educationLevel: "licence", employmentStatus: "etudiant", yearsOfExperience: "5-10", frenchLevel: "c1_c2", englishLevel: "b1", graduationYear: "2023" });
  });
});
