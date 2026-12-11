import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { currentAdvisorLoad, normalizeAssignmentRule, planAutoAssignment, ruleSpecificity, type AssignmentDossier, type AssignmentRule } from "../shared/autoAssignment";

const dossier = (patch: Partial<AssignmentDossier>): AssignmentDossier => ({
  ref: "online_1", reference: "3M-0001", fullName: "Awa N.", source: "web", stage: "nouveau", destination: "Canada", visaType: "Canada RP", assignedTo: null, createdAt: "2026-12-01T00:00:00Z", ...patch,
});
const rule = (patch: Partial<AssignmentRule>): AssignmentRule => ({ adminEmail: "a@3m.test", adminName: "A", countries: [], procedures: [], maxOpen: null, active: true, ...patch });

describe("affectation automatique des dossiers aux conseillers", () => {
  it("ne réaffecte jamais un dossier déjà confié", () => {
    const plan = planAutoAssignment({
      dossiers: [dossier({ ref: "online_1", assignedTo: "b@3m.test" }), dossier({ ref: "online_2" })],
      rules: [rule({ adminEmail: "a@3m.test" })],
    });
    expect(plan.proposals.map((proposal) => proposal.ref)).toEqual(["online_2"]);
    expect(plan.alreadyAssigned).toBe(1);
    // même si on le demande explicitement
    const forced = planAutoAssignment({ dossiers: [dossier({ ref: "online_1", assignedTo: "b@3m.test" })], rules: [rule({})], onlyRefs: ["online_1"] });
    expect(forced.proposals).toEqual([]);
  });

  it("choisit le conseiller qui couvre le pays et la procédure, la règle la plus précise d'abord", () => {
    const rules = [
      rule({ adminEmail: "general@3m.test", adminName: "Général" }),
      rule({ adminEmail: "canada@3m.test", adminName: "Canada", countries: ["Canada"] }),
      rule({ adminEmail: "canada-rp@3m.test", adminName: "Canada RP", countries: ["canada"], procedures: ["residence"] }),
    ];
    const plan = planAutoAssignment({
      dossiers: [
        dossier({ ref: "online_1", destination: "CANADA", visaType: "Entrée Express" }),
        dossier({ ref: "online_2", destination: "Canada", visaType: "Permis de travail" }),
        dossier({ ref: "online_3", destination: "France", visaType: "Visa visiteur" }),
      ],
      rules,
    });
    const byRef = Object.fromEntries(plan.proposals.map((proposal) => [proposal.ref, proposal.advisorEmail]));
    expect(byRef).toEqual({ online_1: "canada-rp@3m.test", online_2: "canada@3m.test", online_3: "general@3m.test" });
  });

  it("répartit selon la charge et respecte la capacité maximale", () => {
    const dossiers = [
      dossier({ ref: "agency_9", source: "agence", stage: "documents", assignedTo: "a@3m.test" }), // charge actuelle de A
      dossier({ ref: "online_1", createdAt: "2026-12-01T00:00:00Z" }),
      dossier({ ref: "online_2", createdAt: "2026-12-02T00:00:00Z" }),
      dossier({ ref: "online_3", createdAt: "2026-12-03T00:00:00Z" }),
    ];
    const plan = planAutoAssignment({ dossiers, rules: [rule({ adminEmail: "a@3m.test", maxOpen: 2 }), rule({ adminEmail: "b@3m.test", maxOpen: 1 })] });
    expect(plan.proposals.map((proposal) => `${proposal.ref}>${proposal.advisorEmail}`)).toEqual(["online_1>b@3m.test", "online_2>a@3m.test"]);
    expect(plan.unmatched).toEqual([expect.objectContaining({ ref: "online_3", reason: expect.stringContaining("pleine charge") })]);
    expect(plan.loadAfter).toEqual({ "a@3m.test": 2, "b@3m.test": 1 });
  });

  it("signale les dossiers qu'aucune règle ne couvre et ignore les règles en pause", () => {
    const plan = planAutoAssignment({ dossiers: [dossier({ destination: "Japon", visaType: "Études" })], rules: [rule({ countries: ["Canada"] }), rule({ adminEmail: "pause@3m.test", active: false })] });
    expect(plan.proposals).toEqual([]);
    expect(plan.unmatched[0].reason).toBe("Aucun conseiller ne couvre Japon · Études");
  });

  it("ne touche ni aux dossiers décidés ni aux comptes sans dossier", () => {
    const plan = planAutoAssignment({ dossiers: [dossier({ ref: "online_1", stage: "approuve" }), dossier({ ref: "account_2", source: "compte" }), dossier({ ref: "evaluation_3", source: "evaluation" })], rules: [rule({})] });
    expect(plan.proposals).toEqual([]);
    expect(currentAdvisorLoad([dossier({ assignedTo: "A@3m.test", stage: "traitement" }), dossier({ assignedTo: "a@3m.test", stage: "refuse" })])).toEqual({ "a@3m.test": 1 });
  });

  it("nettoie une règle saisie (pays sans doublon, procédures connues, capacité bornée)", () => {
    expect(normalizeAssignmentRule({ countries: "canada, Canada ; Côte d'Ivoire, Non spécifiée", procedures: ["residence", "inconnu", "travail"], maxOpen: 0 })).toEqual({ countries: ["Canada", "Côte d'Ivoire"], procedures: ["residence", "travail"], maxOpen: null });
    expect(normalizeAssignmentRule({ countries: [], procedures: [], maxOpen: 9999 }).maxOpen).toBe(500);
    expect(ruleSpecificity(rule({ countries: ["Côte d’Ivoire"] }), "cote d ivoire", "travail")).toBe(2);
  });

  it("écrit l'affectation seulement si le dossier est toujours sans responsable, et réserve les réglages à la direction", () => {
    const store = readFileSync("server/services/advisorAssignmentStore.ts", "utf8");
    expect(store).toContain("isNull(applications.adminAssignedTo)");
    expect(store).toContain("isNull(agencyDossiers.assignedToAdmin)");
    expect(store).toContain("CREATE TABLE IF NOT EXISTS advisor_assignment_rules");
    const router = readFileSync("server/routers/dailyWorkboard.ts", "utf8");
    expect(router).toContain('role === null || role === "direction"');
    for (const mutation of ["saveAssignmentRule", "setAutoAssignment", "applyAssignment"]) expect(router).toMatch(new RegExp(`${mutation}: publicProcedure[\\s\\S]*?requireManager`));
    // l'automatisation quotidienne n'affecte que si la direction l'a activée
    const automation = readFileSync("server/services/pilotageAutomation.ts", "utf8");
    expect(automation).toContain("getAutoAssignmentSetting(db)).autoEnabled");
  });
});
