import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AFTER_DECISION_TASKS, CIRCUITS, EMPTY_CIRCUIT, afterDecisionTasksFor, buildCircuitView, checkWorkflowCoherence, deadlineState, gatesForStep, stepsForProcedure,
  validateDeadline, type CircuitRecord, type DossierFacts,
} from "../shared/procedureCircuit";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const record = (over: Partial<CircuitRecord> = {}): CircuitRecord => ({ ...EMPTY_CIRCUIT, history: [], markers: {}, countrySteps: {}, deadlines: [], ...over });
const facts = (over: Partial<DossierFacts> = {}): DossierFacts => ({ status: "documents", paymentConfirmed: true, protocolSigned: true, documentsComplete: false, hasAdmissionDocument: false, hasAccommodationDocument: false, ...over });

describe("circuit : une procédure, ses étapes", () => {
  it("chaque procédure a ses propres étapes (admission pour les études, invitation pour la résidence, droits du portail pour l'e-Visa)", () => {
    expect(stepsForProcedure("Luxembourg · Études")?.some((step) => step.key === "admission")).toBe(true);
    expect(stepsForProcedure("Canada · Résidence permanente")?.some((step) => step.key === "invitation")).toBe(true);
    expect(stepsForProcedure("Maroc · e-Visa")?.some((step) => step.key === "authorization")).toBe(true);
    expect(stepsForProcedure("Pays inconnu")).toBeNull();
    // Aucune procédure hors travail ne parle d'employeur.
    for (const kind of ["etudes", "visiteur", "famille", "residence", "evisa"] as const) {
      expect(CIRCUITS[kind].map((step) => step.label.fr).join(" ")).not.toMatch(/employeur|agence|recrutement/i);
    }
  });

  it("conditions de passage par procédure : lettre d'admission, hébergement, invitation, droits du portail", () => {
    const etudes = CIRCUITS.etudes.find((step) => step.key === "visa_request")!;
    expect(gatesForStep(etudes, facts(), record()).find((gate) => gate.gate === "admission")?.ok).toBe(false);
    expect(gatesForStep(etudes, facts({ hasAdmissionDocument: true }), record()).find((gate) => gate.gate === "admission")?.ok).toBe(true);
    expect(gatesForStep(etudes, facts(), record({ markers: { admission_letter: { at: "2026-11-30", by: "a@b.c" } } })).find((gate) => gate.gate === "admission")?.ok).toBe(true);
    const visite = CIRCUITS.visiteur.find((step) => step.key === "application")!;
    expect(gatesForStep(visite, facts({ documentsComplete: true }), record()).some((gate) => gate.gate === "accommodation" && !gate.ok)).toBe(true);
    const residence = CIRCUITS.residence.find((step) => step.key === "application")!;
    expect(gatesForStep(residence, facts(), record()).some((gate) => !gate.ok)).toBe(true);
    const evisa = CIRCUITS.evisa.find((step) => step.key === "authorization")!;
    expect(gatesForStep(evisa, facts(), record({ markers: { portal_fees_paid: { at: "x", by: "y" } } })).every((gate) => gate.ok)).toBe(true);
  });

  it("la vue indique l'étape courante, l'étape suivante et si elle est bloquée", () => {
    const view = buildCircuitView({ procedureLabel: "Canada · Études", facts: facts({ status: "traitement", documentsComplete: false }), record: record({ currentStep: "documents" }) })!;
    expect(view.steps[view.currentIndex].key).toBe("documents");
    expect(view.next?.key).toBe("institutions");
    expect(view.next?.blocked).toBe(true);
    expect(buildCircuitView({ procedureLabel: "Pays inconnu", facts: facts(), record: record() })).toBeNull();
  });
});

describe("une procédure « à qualifier » n'est jamais prise pour du travail", () => {
  it("« À qualifier » reste non qualifiée (ni employeur ni CV imposé), « travailleur qualifié » reste du travail", async () => {
    const { resolveProcedureKind } = await import("../shared/procedureKind");
    expect(resolveProcedureKind("À qualifier")).toBe("autre");
    expect(resolveProcedureKind("Procédure à qualifier")).toBe("autre");
    expect(resolveProcedureKind("Travailleur qualifié")).toBe("travail");
    expect(resolveProcedureKind("Skilled qualified worker")).toBe("travail");
    expect(stepsForProcedure("À qualifier")).toBeNull();
  });
});

describe("circuit : cohérence et échéances", () => {
  it("détecte un dossier transmis sans protocole, des pièces sans paiement et un statut de placement hors travail", () => {
    const codes = (label: string, over: Partial<DossierFacts>) => checkWorkflowCoherence({ procedureLabel: label, facts: facts(over), record: record() }).map((finding) => finding.code);
    expect(codes("Canada · Études", { status: "soumis", protocolSigned: false })).toContain("submitted_without_protocol");
    expect(codes("Canada · Études", { status: "documents_recus", paymentConfirmed: false })).toContain("documents_without_payment");
    expect(codes("Canada · Résidence permanente", { status: "en_cours_recrutement" })).toContain("placement_status_on_other_procedure");
    expect(codes("Canada · Travail", { status: "en_cours_recrutement" })).not.toContain("placement_status_on_other_procedure");
    expect(codes("Pays inconnu", {})).toEqual(["unknown_procedure"]);
  });

  it("classe les échéances (dépassée, bientôt, à venir, faite) et valide leur saisie", () => {
    const now = new Date("2026-11-30T10:00:00Z");
    expect(deadlineState({ dueOn: "2026-11-20" }, now)).toBe("overdue");
    expect(deadlineState({ dueOn: "2026-12-03" }, now)).toBe("soon");
    expect(deadlineState({ dueOn: "2027-02-01" }, now)).toBe("later");
    expect(deadlineState({ dueOn: "2026-11-20", doneAt: "2026-11-21" }, now)).toBe("done");
    expect(validateDeadline({ label: "Ad", dueOn: "2026-12-01" })).toMatch(/objet/);
    expect(validateDeadline({ label: "Date limite d'admission", dueOn: "demain" })).toMatch(/invalide/);
    expect(validateDeadline({ label: "Date limite d'admission", dueOn: "2026-12-01" })).toBeNull();
  });
});

describe("après une décision favorable", () => {
  it("billet, assurance, logement et formalités d'arrivée, adaptés à la procédure", () => {
    const tags = (label: string) => afterDecisionTasksFor(label).map((task) => task.tag);
    expect(tags("Luxembourg · Études")).toEqual(["ticket", "insurance", "lodging", "arrival"]);
    expect(tags("France · Visiteur")).toEqual(["ticket", "insurance", "lodging"]);
    expect(tags("Maroc · e-Visa")).toContain("authorization");
    expect(tags("Maroc · e-Visa")).not.toContain("lodging");
    expect(tags("Pays inconnu")).toEqual([]);
    for (const kind of ["etudes", "visiteur", "famille", "residence", "evisa"] as const) {
      expect(AFTER_DECISION_TASKS[kind].map((task) => `${task.title} ${task.description}`).join(" ")).not.toMatch(/employeur|recrutement|agence partenaire/i);
    }
  });
});

describe("circuit : branchements", () => {
  it("routeurs, écrans admin et candidat, rappels d'échéances", () => {
    expect(read("server/routers.ts")).toContain("adminProcedureCircuit: adminProcedureCircuitRouter");
    expect(read("server/routers.ts")).toContain("candidateProcedureCircuit: candidateProcedureCircuitRouter");
    const router = read("server/routers/adminProcedureCircuit.ts");
    for (const name of ["state:", "move:", "setMarker:", "setCountryStep:", "addDeadline:", "updateDeadline:", "createAfterDecisionTasks:", "board:"]) expect(router).toContain(name);
    expect((router.match(/requireValidAdminSession\(input\.sessionToken\)/g) ?? []).length).toBeGreaterThanOrEqual(8);
    const service = read("server/services/procedureCircuit.ts");
    // Dérogation motivée et journalisée ; retour en arrière motivé ; passage une étape à la fois.
    expect(service).toContain("CONDITIONS_NON_REMPLIES");
    expect(service).toContain("circuit_override");
    expect(service).toContain("Passez les étapes une par une.");
    expect(service).toContain("Un retour en arrière exige un motif");
    expect(service).toContain('target.stage === "after"');
    expect(read("server/_core/index.ts")).toContain("startCircuitDeadlineAuto();");
    expect(read("client/src/components/Candidate360Workspace.tsx")).toContain("<AdminProcedureCircuitPanel");
    expect(read("client/src/pages/AdminDashboard.tsx")).toContain('<TabsContent value="circuit-board"');
    expect(read("client/src/pages/EvaluationSpace.tsx")).toContain("<ClientProcedureCircuitCard />");
  });
});
