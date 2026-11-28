import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { passportExpiryStatus } from "../shared/passportIdentity";
import {
  INCOMPLETE_PREFIX, TASK_TEMPLATES, coarseStage, completenessFromChecklist, incompleteMessage, requiredPassportMonths, tasksForDossier, validateValidityRules,
} from "../shared/procedureWorkflow";
import { summarizeCountryProcedureChecklist } from "../shared/countryProcedureChecklist";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("étape grossière, quel que soit le vocabulaire de statut", () => {
  it("dossiers en ligne et comptes se ramènent aux mêmes étapes", () => {
    expect(coarseStage("en_attente_documents")).toBe("documents");
    expect(coarseStage("documents")).toBe("documents");
    expect(coarseStage("en_cours_recrutement")).toBe("traitement");
    expect(coarseStage("traitement")).toBe("traitement");
    expect(coarseStage("soumis")).toBe("soumis");
    expect(coarseStage("visa_approuve")).toBe("decided");
    expect(coarseStage("refuse")).toBe("decided");
    expect(coarseStage("inconnu")).toBeNull();
  });
});

describe("tâches internes propres à la procédure", () => {
  it("chaque procédure a ses propres tâches à chaque étape", () => {
    for (const stage of ["documents", "traitement", "soumis"] as const) {
      const titles = Object.values(TASK_TEMPLATES).map((byStage) => byStage![stage].map((task) => task.key).join("|"));
      expect(new Set(titles).size).toBe(titles.length);
    }
  });
  it("travail ≠ études ≠ e-Visa à l'étape traitement", () => {
    const keys = (label: string) => tasksForDossier(label, "en_cours_recrutement").map((task) => task.key);
    expect(keys("Luxembourg · Travail")).toEqual(["match_partners", "send_profile"]);
    expect(keys("France · Études")).toEqual(["choose_institutions", "send_applications"]);
    expect(keys("Canada · e-Visa / autorisation électronique")).toEqual(["file_evisa"]);
    expect(keys("Canada · Canada RP")).toEqual(["prepare_selection_profile"]);
  });
  it("aucune tâche pour une étape sans modèle, un dossier décidé ou une procédure inconnue ; étiquette stable (idempotence)", () => {
    expect(tasksForDossier("Canada · Travail", "bilan_envoye")).toEqual([]);
    expect(tasksForDossier("Canada · Travail", "visa_approuve")).toEqual([]);
    expect(tasksForDossier(null, "documents_recus")).toEqual([]);
    const tag = tasksForDossier("Canada · Travail", "documents_recus")[0].tag;
    expect(tag).toBe("[auto:documents:verify_cv]");
    expect(tasksForDossier("Canada · Travail", "paye")[0].tag).toBe(tag);
  });
  it("le service ne crée jamais deux fois la même tâche, ne touche pas aux dossiers fermés, et tourne toutes les heures", () => {
    const service = read("./services/procedureWorkflow.ts");
    expect(service).toContain("have.has(`${row.id}|${task.tag}`)");
    expect(service).toContain("isNull(cases.closedAt)");
    expect(service).toContain("PROCEDURE_WORKFLOW_AUTO");
    expect(read("./_core/index.ts")).toContain("startProcedureWorkflowAuto()");
  });
});

describe("complétude des pièces avant transmission", () => {
  const complete = summarizeCountryProcedureChecklist({ destination: "Canada", procedureType: "Travail", documents: [] });
  it("sans aucune pièce : liste des manquantes dans le message de refus", () => {
    const completeness = completenessFromChecklist(complete);
    expect(completeness.complete).toBe(false);
    expect(completeness.missing.length).toBeGreaterThan(0);
    const message = incompleteMessage(completeness);
    expect(message.startsWith(INCOMPLETE_PREFIX)).toBe(true);
    expect(message).toContain(completeness.missing[0]);
  });
  it("toutes les pièces reçues : complet", () => {
    const docs = complete.lines.map((line) => ({ documentType: line.documentType, documentName: line.documentType, status: "verified" }));
    const full = summarizeCountryProcedureChecklist({ destination: "Canada", procedureType: "Travail", documents: docs });
    expect(completenessFromChecklist(full).complete).toBe(true);
  });
  it("la liste dépend de la procédure : une même série de pièces n'est pas complète pour toutes les procédures", () => {
    const work = summarizeCountryProcedureChecklist({ destination: "Canada", procedureType: "Travail", documents: [] });
    const study = summarizeCountryProcedureChecklist({ destination: "Canada", procedureType: "Études", documents: [] });
    expect(work.lines.map((line) => line.documentType)).not.toEqual(study.lines.map((line) => line.documentType));
  });
  it("transmission : refusée avec la liste, sauf dérogation motivée (10 caractères) journalisée", () => {
    const gate = read("./services/submissionGate.ts");
    expect(gate).toContain("OVERRIDE_REASON_MIN_LENGTH");
    expect(gate).toContain("submission_incomplete_override");
    expect(gate).toContain("Sans compte, aucune pièce ne peut être vérifiée : pas de blocage inventé.");
    expect(read("./routers/adminCandidateManagement.ts")).toContain('input.status === "soumis_agences" && previousStatus !== "soumis_agences"');
    expect(read("../client/src/pages/CandidatesManager.tsx")).toContain("PIECES_INCOMPLETES:");
  });
});

describe("validité du passeport selon le pays et la procédure", () => {
  const rules = [
    { country: "Canada", kind: "travail" as const, months: 9 },
    { country: "Canada", kind: null, months: 7 },
    { country: null, kind: "etudes" as const, months: 12 },
  ];
  it("la règle la plus précise l'emporte ; 6 mois par défaut", () => {
    expect(requiredPassportMonths({ destination: "Canada", procedureLabel: "Travail", rules })).toEqual({ months: 9, source: "country_kind" });
    expect(requiredPassportMonths({ destination: "canada", procedureLabel: "Tourisme / visite", rules })).toEqual({ months: 7, source: "country" });
    expect(requiredPassportMonths({ destination: "France", procedureLabel: "Études", rules })).toEqual({ months: 12, source: "kind" });
    expect(requiredPassportMonths({ destination: "France", procedureLabel: "Travail", rules })).toEqual({ months: 6, source: "default" });
    expect(requiredPassportMonths({ destination: "France", procedureLabel: "", rules })).toEqual({ months: 6, source: "default" });
  });
  it("la durée exigée change le verdict du même passeport", () => {
    const today = new Date("2026-11-28T00:00:00Z");
    const expiry = "2027-08-01";
    expect(passportExpiryStatus(expiry, today, null, 6).status).toBe("ok");
    expect(passportExpiryStatus(expiry, today, null, 12).status).toBe("too_short");
    expect(passportExpiryStatus("2026-10-01", today, null, 6).status).toBe("expired");
  });
  it("validation des règles saisies", () => {
    expect(validateValidityRules(rules)).toBeNull();
    expect(validateValidityRules([{ country: "Canada", kind: null, months: 40 }])).toMatch(/entre 0 et 24/);
    expect(validateValidityRules([{ country: null, kind: null, months: 6 }])).toMatch(/pays, une procédure/);
    expect(validateValidityRules([{ country: "Canada", kind: null, months: 6 }, { country: "canada", kind: null, months: 7 }])).toMatch(/Deux lignes/);
  });
  it("le client est prévenu UNE fois par changement d'état, et les écrans sont branchés", () => {
    const service = read("./services/procedureWorkflow.ts");
    expect(service).toContain("existing?.value === signature");
    expect(service).toContain("emailAllowed");
    expect(read("../client/src/pages/AdminDashboard.tsx")).toContain('<TabsContent value="tasks"');
    expect(read("../client/src/components/AdminWorkQueueBar.tsx")).toContain("overdue-tasks");
    expect(read("./routers.ts")).toContain("adminProcedureWorkflow: adminProcedureWorkflowRouter");
  });
});
