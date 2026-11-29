import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ADVANCE_TARGETS, advanceStageLabel, planStageAdvance } from "../shared/stageAdvancePlan";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
const info = { fullName: "Awa Ndiaye", reference: "3M-AGN-0007" };
const details = (guided: Record<string, unknown> | undefined, adminStatus = "DOCUMENTS_CHECK") => ({ stageCoherence: { adminStatus, guided } });

describe("avancer par lot · plan", () => {
  it("un dossier conforme avance vers l'étape proposée par la fiche", () => {
    const line = planStageAdvance("agency_7", details({ canAdvance: true, nextStage: "SUBMITTED" }), undefined, info);
    expect(line).toMatchObject({ canAdvance: true, to: "SUBMITTED", fullName: "Awa Ndiaye", reference: "3M-AGN-0007", from: "DOCUMENTS_CHECK" });
    expect(line.reason).toBe("Documents → Suivi & dépôt");
  });
  it("un dossier bloqué garde la raison donnée par la fiche", () => {
    const line = planStageAdvance("online_3", details({ canAdvance: false, nextStage: "DOCUMENTS_CHECK", reason: "Le paiement d’ouverture doit être confirmé." }));
    expect(line).toMatchObject({ canAdvance: false, to: null, reason: "Le paiement d’ouverture doit être confirmé." });
  });
  it("la décision favorable n'avance jamais en lot", () => {
    const line = planStageAdvance("online_3", details({ canAdvance: true, nextStage: "APPROVED" }, "SUBMITTED"));
    expect(line.canAdvance).toBe(false);
    expect(line.reason).toMatch(/dossier par dossier/);
    expect(ADVANCE_TARGETS).not.toContain("APPROVED");
  });
  it("sans calcul des prérequis (fiche incomplète), le dossier n'avance jamais à l'aveugle", () => {
    const line = planStageAdvance("online_5", { stageCoherence: null }, undefined, info);
    expect(line).toMatchObject({ canAdvance: false, to: null });
    expect(line.reason).toMatch(/Prérequis non calculables/);
    expect(planStageAdvance("online_5", details(undefined)).canAdvance).toBe(false);
  });
  it("un compte sans dossier, une évaluation ou une fiche illisible n'avancent pas", () => {
    expect(planStageAdvance("account_4", null).canAdvance).toBe(false);
    expect(planStageAdvance("evaluation_4", null).canAdvance).toBe(false);
    expect(planStageAdvance("online_9", null, "Erreur réseau")).toMatchObject({ canAdvance: false, reason: "Erreur réseau" });
    expect(planStageAdvance("online_9", details({ canAdvance: true, nextStage: null }))).toMatchObject({ canAdvance: false });
  });
  it("donne des libellés lisibles", () => {
    expect(advanceStageLabel("PUBLISHED")).toBe("Ouverture (bilan & paiement)");
    expect(advanceStageLabel(null)).toBe("—");
  });
});

describe("avancer par lot · câblage", () => {
  it("la fenêtre contrôle d'abord, confirme, puis réutilise updateCandidateStatus (mêmes garde-fous que la fiche)", () => {
    const dialog = read("client/src/components/StageAdvanceDialog.tsx");
    expect(dialog).toContain("utils.admin.getCandidate360.fetch");
    expect(dialog).toContain("trpc.admin.updateCandidateStatus.useMutation");
    expect(dialog).toContain("window.confirm");
    expect(dialog).toContain("notifyClient");
    expect(read("client/src/pages/CandidatesManager.tsx")).toContain('data-testid="stage-advance-open"');
  });
});
