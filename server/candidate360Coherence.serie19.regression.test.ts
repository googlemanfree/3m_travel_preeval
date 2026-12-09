import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { candidate360WorkflowLabel, toCandidate360WorkflowStatus, CANDIDATE360_WORKFLOW_STATUSES } from "../shared/candidate360Workflow";
import { procedureStatusText } from "../client/src/components/AdminSimultaneousProceduresBoard";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("fiche 360 : un statut brut du dossier source est lu comme l'étape de pilotage équivalente", () => {
  it("statuts des dossiers en ligne et agence → étape 360", () => {
    expect(toCandidate360WorkflowStatus("en_attente_documents")).toBe("documents_review");
    expect(toCandidate360WorkflowStatus("documents_requis")).toBe("documents_review");
    expect(toCandidate360WorkflowStatus("en_attente_paiement")).toBe("payment_review");
    expect(toCandidate360WorkflowStatus("soumis_agences")).toBe("submitted");
    expect(toCandidate360WorkflowStatus("visa_approuve")).toBe("completed");
    expect(toCandidate360WorkflowStatus("refuse")).toBe("rejected");
    expect(toCandidate360WorkflowStatus("en_cours")).toBe("processing");
    expect(toCandidate360WorkflowStatus("inconnu")).toBe("new");
    expect(toCandidate360WorkflowStatus(null)).toBe("new");
    for (const status of CANDIDATE360_WORKFLOW_STATUSES) expect(toCandidate360WorkflowStatus(status)).toBe(status);
  });

  it("jamais de code brut à l'écran", () => {
    expect(candidate360WorkflowLabel("en_attente_documents")).toBe("Documents à vérifier");
    expect(procedureStatusText("documents_review")).toBe("Documents à vérifier");
    expect(procedureStatusText("en_attente_documents")).toBe("Documents attendus");
    expect(procedureStatusText(null)).toBe("—");
  });

  it("la fiche, le serveur et les badges passent par la normalisation", () => {
    const workspace = read("client/src/components/Candidate360Workspace.tsx");
    const admin = read("server/routers/admin.ts");
    expect(workspace).toContain("setWorkflowStatus(toCandidate360WorkflowStatus(data.operationalCase.currentStatus))");
    expect(workspace).toContain('<StateBadge status={workflowStatus} kind="workflow" />');
    expect(workspace).toContain('approved: "Validée", verified: "Validée"');
    expect(admin).toContain("workflowStatus: workflowStatusForRules,");
  });

  it("dossier actif : la fiche 360 reprend l'avancement du cockpit (un seul pourcentage)", () => {
    const dashboard = read("client/src/pages/AdminDashboard.tsx");
    const workspace = read("client/src/components/Candidate360Workspace.tsx");
    expect(dashboard).toContain("progressOverride={activeCockpitProgress}");
    expect(workspace).toContain("if (progressOverride) return { value: progressOverride.percent");
  });
});
