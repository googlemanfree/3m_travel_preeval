import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { evaluationEducationFromRegistration, evaluationEmploymentFromRegistration, evaluationLanguageLevelFromCv, evaluationPrefillFromRegistration } from "../shared/registrationProfilePrefill";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("évaluation : ce qui est déjà connu n'est jamais redemandé", () => {
  it("traduit les réponses de l'inscription dans le vocabulaire du formulaire d'évaluation", () => {
    expect(evaluationEducationFromRegistration("Licence / Bachelor")).toBe("licence");
    expect(evaluationEducationFromRegistration("Formation professionnelle / BTS")).toBe("bac2");
    expect(evaluationEducationFromRegistration("Baccalauréat")).toBe("bac");
    expect(evaluationEducationFromRegistration("Master")).toBe("master");
    expect(evaluationEducationFromRegistration("Autre")).toBe("");
    expect(evaluationEmploymentFromRegistration("Salarié(e)")).toBe("employe");
    expect(evaluationEmploymentFromRegistration("Indépendant(e) / entrepreneur")).toBe("independant");
    expect(evaluationEmploymentFromRegistration("Étudiant(e)")).toBe("etudiant");
    expect(evaluationEmploymentFromRegistration("Sans emploi")).toBe("sans_emploi");
    expect(evaluationPrefillFromRegistration({ phone: " +237679656668 ", nationality: "Camerounaise", educationLevel: "Master", employmentStatus: "Étudiant(e)", visaType: "Études" }))
      .toEqual({ phone: "+237679656668", nationality: "Camerounaise", educationLevel: "master", employmentStatus: "etudiant", projectType: "etudes" });
    expect(evaluationPrefillFromRegistration({ visaType: "Autre" })).toEqual({});
    expect(evaluationPrefillFromRegistration(null)).toEqual({});
  });

  it("le niveau « débutant » du CV devient une option réelle du formulaire", () => {
    expect(evaluationLanguageLevelFromCv("debutant")).toBe("a1_a2");
    expect(evaluationLanguageLevelFromCv("c1_c2")).toBe("c1_c2");
  });

  it("la page d'évaluation lit le profil d'inscription, lit le CV dès son choix et le place avant les champs qu'il remplit", () => {
    const page = read("client/src/pages/Evaluation.tsx");
    expect(page).toContain("trpc.candidate.getProfile.useQuery");
    expect(page).toContain("evaluationPrefillFromRegistration");
    expect(page).toContain("void extractAndAutoFill(file);");
    // Le bloc CV est avant « État civil & famille » (il remplit les champs qui suivent).
    expect(page.indexOf('data-testid="evaluation-cv-first"')).toBeGreaterThan(0);
    expect(page.indexOf('data-testid="evaluation-cv-first"')).toBeLessThan(page.indexOf("<SectionTitle>État civil & famille</SectionTitle>"));
    expect(page).toContain('data-testid="cv-refine"');
  });

  it("l'inscription et l'évaluation n'attendent plus l'envoi des e-mails ni du PDF pour répondre", () => {
    const evaluation = read("server/routers/evaluation.ts");
    expect(evaluation).toContain("const receptionEmailTask");
    expect(evaluation).toContain("const countryFormTask");
    expect(evaluation).toContain("Promise.race([receptionEmailTask");
    const candidate = read("server/routers/candidate.ts");
    expect(candidate).toContain("Promise.race([sending");
    expect(read("client/src/pages/Register.tsx")).toContain("preloadFaceModel");
  });
});
