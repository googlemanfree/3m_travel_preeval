import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const readProjectFile = (relativePath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relativePath), "utf8");

describe("communications client neutres", () => {
  it("présente l'assistant comme « Assistant virtuel 3M », explicitement automatique, sans exposer les mécanismes internes", () => {
    const widget = readProjectFile("client/src/components/AiCopilotWidgetEnhanced.tsx");
    const copilot = readProjectFile("server/routers/aiCopilot.ts");

    // Décision de la direction (1er décembre) : l'assistant se déclare automatique et n'est jamais confondu avec une personne.
    expect(widget).toContain("Assistant virtuel 3M, un assistant automatique (intelligence artificielle), pas un conseiller humain");
    expect(widget).not.toMatch(/je suis Aureol/i);
    expect(readProjectFile("shared/aureolSiteKnowledge.ts")).toContain("TRANSPARENCE : tu es un assistant automatique");
    expect(copilot).not.toContain('Tu es le "Copilote IA 3M TRAVEL AGENCY"');
  });

  it("emploie des intitulés de rapports et d’évaluation non techniques", () => {
    const cvAnalysis = readProjectFile("server/routers/cvAnalysis.ts");
    const evaluation = readProjectFile("server/routers/evaluation.ts");

    expect(cvAnalysis).toContain("Rapport préparé le");
    expect(cvAnalysis).not.toContain("Rapport généré par l'IA");
    expect(evaluation).toContain("Brouillon préparatoire indisponible ; revue manuelle requise.");
    expect(evaluation).not.toContain("SCORE D'ADMISSIBILITÉ");
    expect(evaluation).not.toContain("generateAIEvaluationReport");
  });
});
