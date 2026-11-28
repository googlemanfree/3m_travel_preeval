import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getEnrichedCandidateJourney } from "../shared/candidateJourneyCatalog";
import { summarizeCountryProcedureChecklist } from "../shared/countryProcedureChecklist";
import { buildAdminDynamicPilotageContext } from "../shared/adminDynamicPilotage";
import { cvBadgeLabel, cvExpectationFor, dossierCvNote, passportPhotoForEmployersApplies } from "../shared/procedureVocabulary";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Parcours « virtuel » de tous les dossiers : chaque pays × chaque procédure non-travail, sur les écrans qui parlent au candidat et à l'administrateur.
const WORK_WORDS = /employeur|visa travail|offre d.emploi|contrat de travail|lmia|eimt|placement|recrutement|adem\b|agences? partenaires?|permis de travail|embauche|salaire/i;
const COUNTRIES = ["Canada", "Luxembourg", "France", "Allemagne", "Belgique", "Suisse", "Pologne", "Royaume-Uni", "Émirats arabes unis", "États-Unis", "Italie", "Espagne", "Portugal", "Australie"];
const NON_WORK = ["Visa d'études", "Visiteur", "Regroupement familial", "Résidence permanente", "Canada RP", "e-Visa"];
const AGENCY_ITEMS = ["Bilan d’évaluation", "Confirmation du bilan", "Preuve ou référence de paiement", "Profil candidat", "Projet et destination", "Pièces justificatives listées"];

describe("cohérence par procédure : aucun employeur ni CV imposé hors du travail", () => {
  it("étapes, éléments requis et liste de pièces de chaque pays × procédure sont exempts de vocabulaire d'employeur", () => {
    const offenders: string[] = [];
    for (const country of COUNTRIES) for (const procedure of NON_WORK) {
      const journey = getEnrichedCandidateJourney(country, procedure, procedure);
      for (const step of journey.steps) {
        for (const text of [step.label, step.description, ...step.requiredInputs]) if (WORK_WORDS.test(text)) offenders.push(`${country}/${procedure} étape « ${step.label} » : ${text}`);
      }
      const checklist = summarizeCountryProcedureChecklist({ destination: country, procedureType: procedure, documents: [] });
      for (const line of checklist.lines) if (WORK_WORDS.test(`${line.documentType} ${line.comment ?? ""}`)) offenders.push(`${country}/${procedure} pièce « ${line.documentType} »`);
      const pilot = buildAdminDynamicPilotageContext({ destination: country, visaType: procedure, procedureLabel: procedure, workflowStatus: "documents", pendingDocuments: 2, openTasks: 1 });
      for (const text of [pilot.reassurance, pilot.nextAction?.label ?? "", pilot.nextAction?.description ?? ""]) if (WORK_WORDS.test(text)) offenders.push(`${country}/${procedure} pilotage : ${text}`);
    }
    expect(offenders).toEqual([]);
  });

  it("une résidence permanente avec conjoint de fait a ses propres étapes : profil de sélection, invitation, preuve d'union", () => {
    const journey = getEnrichedCandidateJourney("Canada", "Résidence permanente", "Résidence permanente");
    const labels = journey.steps.map((step) => step.label);
    expect(labels).toContain("Soumission du profil de résidence");
    expect(labels).toContain("Attente d’invitation ou de nomination");
    expect(labels).not.toContain("Soumission du CV");
    const lines = summarizeCountryProcedureChecklist({ destination: "Canada", procedureType: "Résidence permanente", documents: [] }).lines.map((line) => line.documentType);
    expect(lines.some((line) => /union/i.test(line))).toBe(true);
    expect(lines.some((line) => /contrat|lettre de travail/i.test(line))).toBe(false);
  });

  it("les éléments gérés par l'agence (bilan, paiement, profil contrôlé…) ne sont plus des « pièces manquantes » du candidat", () => {
    for (const procedure of ["Résidence permanente", "Visa d'études", "Visa de travail", "Visiteur"]) {
      const lines = summarizeCountryProcedureChecklist({ destination: "Canada", procedureType: procedure, documents: [] }).lines.map((line) => line.documentType);
      for (const item of AGENCY_ITEMS) expect(lines, `${procedure} : ${item}`).not.toContain(item);
    }
  });

  it("l'en-tête du dossier : le CV et la photo « pour les employeurs » ne sont exigés que pour le travail", () => {
    expect(cvExpectationFor("travail")).toBe("required");
    expect(cvExpectationFor("residence")).toBe("recommended");
    expect(cvExpectationFor("famille")).toBe("optional");
    expect(cvBadgeLabel("travail")).toEqual({ text: "CV non reçu", alert: true });
    expect(cvBadgeLabel("residence")?.alert).toBe(false);
    expect(cvBadgeLabel("evisa")).toBeNull();
    expect(passportPhotoForEmployersApplies("travail")).toBe(true);
    expect(passportPhotoForEmployersApplies("residence")).toBe(false);
    for (const kind of ["residence", "etudes", "visiteur", "famille", "evisa"] as const) {
      expect(dossierCvNote(kind, null)).not.toMatch(/employeur|visa travail/i);
      expect(dossierCvNote(kind, "cv.pdf")).not.toMatch(/employeur|visa travail/i);
    }
    const dashboard = read("client/src/pages/AdminDashboard.tsx");
    expect(dashboard).toContain("passportPhotoForEmployersApplies(headerProcedureKind)");
    expect(dashboard).not.toContain("Après activation visa travail : photo type passeport obligatoire pour employeurs.\"");
    expect(read("client/src/components/Candidate360Workspace.tsx")).toContain("cvExpectationFor(");
  });

  it("le formulaire d'évaluation propose « conjoint de fait / union libre »", () => {
    expect(read("client/src/pages/Evaluation.tsx")).toContain('value="union_libre"');
  });
});
