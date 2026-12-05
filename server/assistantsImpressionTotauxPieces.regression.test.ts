import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { summarizeCountryProcedureChecklist } from "../shared/countryProcedureChecklist";
import { buildCandidateSynthesis } from "../shared/candidateSynthesis";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

describe("assistants flottants : fenêtre de dialogue et focus clavier", () => {
  it("chaque panneau est un dialogue nommé, focalisable, et le focus revient au bouton d'ouverture", () => {
    for (const [file, opener] of [["client/src/components/AiCopilotWidgetEnhanced.tsx", "copilot"], ["client/src/components/SmartFlightAssistant.tsx", "flight"]] as const) {
      const source = read(file);
      expect(source, file).toContain('role="dialog"');
      expect(source, file).toContain("tabIndex={-1}");
      expect(source, file).toContain("ref={panelRef}");
      expect(source, file).toContain(`data-assistant-opener="${opener}"`);
      expect(source, file).toContain(`[data-assistant-opener="${opener}"]`);
    }
    const hook = read("client/src/hooks/useDialogFocus.ts");
    expect(hook).toContain("panelRef.current?.focus()");
    expect(hook).toContain("document.querySelector<HTMLElement>(restoreSelector)?.focus()");
  });
});

describe("impression des pages publiques", () => {
  const css = read("client/src/index.css");
  const printStart = css.indexOf("/* Impression des pages publiques");
  const printBlock = css.slice(printStart, css.indexOf("Cartes cliquables : relief au survol"));
  it("masque bannière de cookies, boutons flottants, en-tête collé et barre de lecture", () => {
    for (const needle of ['[data-testid="cookie-consent"]', ".floating-tools-stack", ".safe-bottom-floating", ".glass-nav", "pointer-events-none.fixed.inset-x-0.top-0", "display: none !important"]) {
      expect(printBlock, needle).toContain(needle);
    }
  });
  it("ne masque pas les boîtes de dialogue (aperçus de reçus et de PDF imprimables)", () => {
    expect(printBlock).not.toContain('[role="dialog"]');
  });
});

describe("totaux de pièces : un seul calcul pour tous les écrans", () => {
  const documents = [{ documentType: "CV du candidat", documentName: "cv.pdf", verificationStatus: "pending" }];
  it("une même pièce demandée sous deux libellés compte une fois", () => {
    const snapshot = summarizeCountryProcedureChecklist({ destination: "Canada", procedureType: "Travail", documents });
    const labels = snapshot.lines.map((line) => line.documentType);
    expect(snapshot.lines.filter((line) => /^cv/i.test(line.documentType))).toHaveLength(1);
    expect(snapshot.total).toBe(labels.length);
  });
  it("une pièce reçue sous un autre nom est reconnue (CV du candidat → CV actualisé)", () => {
    const snapshot = summarizeCountryProcedureChecklist({ destination: "Canada", procedureType: "Travail", documents });
    expect(snapshot.lines.find((line) => /^cv/i.test(line.documentType))?.state).toBe("received");
    expect(snapshot.received).toBeGreaterThanOrEqual(1);
  });
  it("une pièce refusée reste à remplacer, une pièce vérifiée reste vérifiée", () => {
    const rejected = summarizeCountryProcedureChecklist({ destination: "Canada", procedureType: "Travail", documents: [{ documentType: "CV du candidat", verificationStatus: "rejected" }] });
    expect(rejected.replace).toBe(1);
    const verified = summarizeCountryProcedureChecklist({ destination: "Canada", procedureType: "Travail", documents: [{ documentType: "Passeport valide", verificationStatus: "verified" }] });
    expect(verified.lines.find((line) => /passeport/i.test(line.documentType))?.state).toBe("verified");
  });
  it("la synthèse et la liste de pièces donnent les mêmes totaux (hors étapes ultérieures du parcours)", () => {
    const checklist = summarizeCountryProcedureChecklist({ destination: "Canada", procedureType: "Travail", documents });
    const synthesis = buildCandidateSynthesis({
      now: new Date("2026-12-05T10:00:00Z"), candidate: {}, destination: "Canada", visaType: "Travail", procedureLabel: "Travail", projectType: "travail",
      details: null, columns: {}, checklist, documents, officialSources: [],
    });
    expect(synthesis.documents.total + synthesis.documents.laterSteps).toBe(checklist.total);
    expect(synthesis.documents.laterSteps).toBeGreaterThan(0);
  });
});

describe("formulaires : saisie automatique de l'e-mail", () => {
  it("les champs e-mail du site portent autocomplete=\"email\"", () => {
    for (const file of ["client/src/components/OfficeContactPanel.tsx", "client/src/pages/ForgotPassword.tsx", "client/src/components/PremiumEvaluationForm.tsx", "client/src/components/FullDossierForm.tsx"]) {
      expect(read(file), file).toContain('autoComplete="email"');
    }
  });
});
