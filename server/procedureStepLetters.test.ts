import { describe, expect, it } from "vitest";
import frToEn from "../client/src/i18n/frToEn.json";
import { translateString } from "../client/src/i18n/domTranslator";
import { getEnrichedCandidateJourney } from "../shared/candidateJourneyCatalog";
import { MILESTONE_LABELS, buildProcedureTrack, officialStepIndexes } from "../shared/procedureMilestones";
import {
  STEP_LETTER_TEMPLATES,
  actionableSteps,
  buildStepChecklistMessage,
  buildStepLetterMessage,
  lettersForStep,
  stepChecklistItems,
} from "../shared/procedureStepLetters";

const dictionary = new Map(Object.entries(frToEn as Record<string, string>));
const context = { fullName: "Awa Ndiaye", dossier: "3M-2026-0042", destination: "Canada" };
const RP_JOURNEYS: Array<[string, string]> = [
  ["Canada", "Résidence permanente"],
  ["Canada", "Québec Arrima"],
  ["Australie", "Résidence permanente"],
  ["Nouvelle-Zélande", "Résidence permanente"],
  ["France", "Résidence permanente"],
];

const track = (destination: string, visa: string, documents: Parameters<typeof buildProcedureTrack>[0]["documents"] = []) =>
  buildProcedureTrack({ journey: getEnrichedCandidateJourney(destination, visa, visa), documents, procedureLabel: visa });

describe("checklist par étape officielle (fiche 360)", () => {
  it("chaque étape porte son explication courte", () => {
    for (const [destination, visa] of RP_JOURNEYS) {
      for (const step of track(destination, visa).steps) expect(step.description.length).toBeGreaterThan(20);
    }
  });

  it("liste les pièces manquantes et à corriger de l'étape, sans rien ajouter", () => {
    const rp = track("Canada", "Résidence permanente", [{ documentType: "Résultats IELTS", verificationStatus: "rejected" }]);
    const language = rp.steps.find((step) => step.id === "language")!;
    const items = stepChecklistItems(language);
    expect(items).toEqual(expect.arrayContaining([{ label: "Test de langue", note: "à corriger" }]));
    expect(items.map((item) => item.label)).toEqual(language.milestones.filter((m) => m.state !== "validated" && m.state !== "received").map((m) => m.label));
    const message = buildStepChecklistMessage(language, context)!;
    expect(message).toContain("Bonjour Awa Ndiaye,");
    expect(message).toContain("« Langue et équivalence »");
    expect(message).toContain("• Test de langue (à corriger)");
    expect(message).not.toMatch(/\{\{|garanti/);
  });

  it("pas de checklist quand toutes les pièces de l'étape sont validées", () => {
    const au = track("Australie", "Résidence permanente", [{ documentType: "Résultats IELTS", verificationStatus: "verified" }]);
    const english = au.steps.find((step) => step.id === "au_english")!;
    expect(english.state).toBe("done");
    expect(buildStepChecklistMessage(english, context)).toBeNull();
    expect(actionableSteps(au).map((step) => step.id)).not.toContain("au_english");
  });
});

describe("modèles de lettres", () => {
  it("proposés sur les étapes qui attendent des attestations d'expérience non validées", () => {
    const nz = track("Nouvelle-Zélande", "Résidence permanente");
    expect(lettersForStep(nz.steps.find((step) => step.id === "nz_experience")!).map((t) => t.id)).toEqual(["experience_attestation", "current_employment"]);
    expect(lettersForStep(nz.steps.find((step) => step.id === "nz_english")!)).toEqual([]);
    const validated = track("Nouvelle-Zélande", "Résidence permanente", [{ documentType: "Attestation d’expérience", verificationStatus: "verified" }]);
    expect(lettersForStep(validated.steps.find((step) => step.id === "nz_experience")!)).toEqual([]);
    const canada = track("Canada", "Résidence permanente");
    // Entrée express : l'évaluation du profil demande les attestations d'expérience ; la langue, non.
    expect(lettersForStep(canada.steps.find((step) => step.id === "evaluation")!).length).toBe(2);
    expect(lettersForStep(canada.steps.find((step) => step.id === "language")!)).toEqual([]);
  });

  it("modèles sobres, à vérifier, en français et en anglais", () => {
    const step = { label: "Expérience professionnelle" };
    for (const template of STEP_LETTER_TEMPLATES) {
      const fr = buildStepLetterMessage(template.id, "fr", step, context);
      const en = buildStepLetterMessage(template.id, "en", step, context);
      for (const message of [fr, en]) {
        expect(message).toContain("Bonjour Awa Ndiaye,");
        expect(message).toContain("programme officiel");
        expect(message).toContain("[Signature");
        expect(message).toContain(`« ${template.label} »`);
        expect(message).not.toMatch(/\{\{|garanti/i);
      }
      expect(en).toMatch(/I, the undersigned/);
      expect(fr).toMatch(/Je soussigné\(e\)/);
    }
  });
});

describe("espace candidat en anglais", () => {
  it("étapes officielles RP, explications et jalons sont tous au dictionnaire", () => {
    const missing: string[] = [];
    for (const [destination, visa] of RP_JOURNEYS) {
      const journey = getEnrichedCandidateJourney(destination, visa, visa);
      for (const index of officialStepIndexes(journey)) {
        for (const text of [journey.steps[index].label, journey.steps[index].description]) if (translateString(text, dictionary) === null) missing.push(text);
      }
    }
    // « CV », « CAQ » : identiques en anglais, mais présents au dictionnaire pour que la phrase « prochaine action » se traduise entière.
    for (const label of MILESTONE_LABELS) if (!dictionary.has(label)) missing.push(label);
    expect(missing).toEqual([]);
  });

  it("titre et prochaine action se traduisent, jamais à moitié", () => {
    const rp = track("Canada", "Résidence permanente");
    expect(translateString(rp.title, dictionary)).toBe("Permanent residence / settlement · Canada");
    expect(rp.nextAction).toMatch(/à fournir dès que vous l’avez/);
    expect(translateString(rp.nextAction!, dictionary)).toMatch(/^Profile assessment: to provide as soon as you have it \(.+\)\.$/);
    expect(translateString("Étape inconnue : pièce à corriger (Test de langue).", dictionary)).toBeNull();
    expect(translateString("Examen médical et biométrie : vérification en cours par votre conseiller (Examen médical, Biométrie).", dictionary)).toBe(
      "Medical exam and biometrics: being checked by your adviser (Medical examination, Biometrics).",
    );
  });
});
