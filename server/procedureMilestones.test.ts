import { describe, expect, it } from "vitest";
import { getEnrichedCandidateJourney } from "../shared/candidateJourneyCatalog";
import { buildProcedureTrack, detectMilestone, milestoneNotificationLine, officialStepIndexes, stepMilestones } from "../shared/procedureMilestones";
import { describeDossierProgress, progressText } from "../shared/dossierProgress";
import { milestoneActivityDescription, requirementNotification } from "./services/caseDesk";
import { computeNextStep } from "../client/src/lib/nextStep";

const labels = (destination: string, visa: string) => {
  const journey = getEnrichedCandidateJourney(destination, visa, visa);
  return officialStepIndexes(journey).map((index) => journey.steps[index].label);
};

describe("étapes différentes selon le type choisi et le pays", () => {
  it("Canada : résidence permanente et visiteur n'ont pas les mêmes étapes officielles", () => {
    const rp = labels("Canada", "Résidence permanente");
    const visitor = labels("Canada", "Visiteur");
    expect(rp).toContain("Invitation à présenter une demande");
    expect(rp).toContain("Examen médical et biométrie");
    expect(visitor).not.toContain("Invitation à présenter une demande");
    expect(rp).not.toEqual(visitor);
  });

  it("Australie et Nouvelle-Zélande : parcours résidence dédiés (jamais visiteur ni générique)", () => {
    const au = getEnrichedCandidateJourney("Australie", "Résidence permanente", "Résidence permanente");
    expect(au.title).toMatch(/Skilled/);
    expect(labels("Australie", "Résidence permanente")).toEqual(expect.arrayContaining(["Évaluation des compétences", "Déclaration d’intérêt dans SkillSelect", "Examens de santé et biométrie"]));
    expect(labels("Australie", "Visiteur")).not.toContain("Évaluation des compétences");
    expect(getEnrichedCandidateJourney("Nouvelle-Zélande", "residence_permanente", null).title).toMatch(/Skilled Migrant/);
  });
});

describe("jalons documentaires", () => {
  it("reconnaît les pièces émises courantes", () => {
    expect(detectMilestone("Examen médical (IME)")).toBe("medical_exam");
    expect(detectMilestone("Attestation de travail", "att_employeur.pdf")).toBe("experience_letters");
    expect(detectMilestone("Évaluation des diplômes (EDE)")).toBe("credential_assessment");
    expect(detectMilestone("Résultats IELTS")).toBe("language_test");
    expect(detectMilestone("Certificat de police")).toBe("police_certificate");
    expect(detectMilestone("Lettre d'invitation de l'hôte")).toBe("host_invitation");
    expect(detectMilestone("Invitation à présenter une demande")).toBe("invitation_to_apply");
    expect(detectMilestone("Photo")).toBeNull();
  });

  it("« si demandé » rend un jalon facultatif", () => {
    const step = { requiredInputs: ["Examen médical", "Biométrie si demandée"] };
    expect(stepMilestones(step)).toEqual([
      { id: "medical_exam", label: "Examen médical", optional: false },
      { id: "biometrics", label: "Biométrie", optional: true },
    ]);
  });

  it("une étape est franchie quand ses pièces obligatoires sont validées ; reçue = en vérification ; refusée = à corriger", () => {
    const journey = getEnrichedCandidateJourney("Australie", "Résidence permanente", "Résidence permanente");
    const track = buildProcedureTrack({
      journey,
      procedureLabel: "Résidence permanente",
      documents: [
        { documentType: "Évaluation des compétences", documentName: "vetassess.pdf", status: "approved" },
        { documentType: "Diplôme", documentName: "licence.pdf", status: "verified" },
        { documentType: "Attestation d'expérience", documentName: "att.pdf", status: "approved" },
        { documentType: "Test d'anglais", documentName: "ielts.pdf", status: "received" },
        { documentType: "Examen médical", documentName: "ime.pdf", status: "rejected" },
      ],
    });
    const state = (label: string) => track.steps.find((step) => step.label === label)?.state;
    expect(state("Évaluation des compétences")).toBe("done");
    expect(state("Test d’anglais reconnu")).toBe("review");
    expect(state("Examens de santé et biométrie")).toBe("to_fix");
    expect(track.done).toBe(1);
    expect(track.currentLabel).toBe("Test d’anglais reconnu");
    expect(track.nextAction).toMatch(/vérification en cours/);
    expect(track.title).toBe("Résidence permanente / installation · Australie");
  });

  it("une demande de pièce encore en attente n'est pas une preuve, une pièce validée l'emporte sur une version refusée", () => {
    const journey = getEnrichedCandidateJourney("Canada", "Résidence permanente", "Résidence permanente");
    const pending = buildProcedureTrack({ journey, documents: [{ documentType: "Examen médical", documentName: "Examen médical", status: "pending" }] });
    expect(pending.evidenceCount).toBe(0);
    const replaced = buildProcedureTrack({ journey, documents: [
      { documentType: "Examen médical", documentName: "v1.pdf", status: "rejected" },
      { documentType: "Examen médical", documentName: "v2.pdf", status: "approved" },
      { documentType: "Biométrie", documentName: "bio.pdf", status: "approved" },
    ] });
    expect(replaced.steps.find((step) => step.label === "Examen médical et biométrie")?.state).toBe("done");
  });

  it("décision favorable : toutes les étapes officielles sont franchies", () => {
    const journey = getEnrichedCandidateJourney("Canada", "Visiteur", "Visiteur");
    const track = buildProcedureTrack({ journey, documents: [], approved: true });
    expect(track.done).toBe(track.total);
  });
});

describe("l'avancement du dossier suit les pièces émises", () => {
  const base = { destination: "Canada", visaType: "Résidence permanente", procedureLabel: "Résidence permanente", dossierStatus: "en_attente_documents", milestones: { paymentConfirmed: true } };

  it("sans pièces fournies, le calcul est inchangé", () => {
    const progress = describeDossierProgress(base);
    expect(progress.procedureTrack).toBeUndefined();
    expect(describeDossierProgress({ ...base, documents: [] }).percent).toBe(progress.percent);
  });

  it("un examen médical et une biométrie validés font monter la jauge, jamais à 100 % avant la décision", () => {
    const before = describeDossierProgress({ ...base, documents: [] });
    const after = describeDossierProgress({ ...base, documents: [
      { documentType: "Examen médical", documentName: "ime.pdf", status: "approved" },
      { documentType: "Biométrie", documentName: "bio.pdf", status: "approved" },
    ] });
    expect(after.percent).toBeGreaterThan(before.percent);
    expect(after.percent).toBeLessThan(100);
    expect(after.procedureTrack?.done).toBe(1);
    expect(progressText(after)).toContain("Étapes officielles franchies : 1 sur 7");
  });
});

describe("notifications, journal et prochaine action", () => {
  it("la validation d'un jalon le dit au candidat et au journal", () => {
    expect(requirementNotification({ kind: "approved", documentType: "Examen médical" }).body).toContain("Jalon de votre procédure enregistré : Examen médical");
    expect(requirementNotification({ kind: "deposited", documentType: "Examen médical" }).body).not.toContain("Jalon");
    expect(requirementNotification({ kind: "approved", documentType: "Passeport" }).body).not.toContain("Jalon");
    expect(milestoneActivityDescription("Attestation de travail")).toMatch(/^Jalon de procédure validé : Attestations d’expérience/);
    expect(milestoneNotificationLine("Photo d'identité")).toBeNull();
  });

  it("une pièce d'étape officielle manquante remplace « aucune action attendue »", () => {
    const step = computeNextStep({ evaluationRequired: false, agreementSignatureRequired: false, procedureStep: { label: "Examen médical et biométrie", action: "Examen médical et biométrie : à fournir dès que vous l’avez (Biométrie).", state: "current", missingCount: 1 } });
    expect(step.id).toBe("procedure-step-document");
    expect(computeNextStep({ evaluationRequired: false, agreementSignatureRequired: false, procedureStep: { label: "X", action: "X", state: "review", missingCount: 0 } }).id).toBe("all-clear");
  });
});
