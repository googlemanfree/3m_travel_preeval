import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeAgencyEmail } from "./services/agencyDossierEmail";

const read = (path: string) => readFileSync(resolve(import.meta.dirname, path), "utf8");

describe("rattachement dossier agence ↔ compte par l'e-mail", () => {
  it("normalise comme le compte client (minuscules, sans espaces)", () => {
    expect(normalizeAgencyEmail("  Jean.Dupont@Gmail.COM ")).toBe("jean.dupont@gmail.com");
    expect(normalizeAgencyEmail(null)).toBe("");
  });

  it("aucune lecture côté client ne compare l'e-mail du dossier agence à l'identique (collation binaire possible)", () => {
    for (const file of [
      "routers/candidate.ts", "routers/candidatePrivacy.ts", "routers/placementPortal.ts", "routers/unifiedRequests.ts",
      "services/clientReceipts.ts", "services/candidateMessageDossiers.ts", "services/deliverDynamicRelance.ts",
      "services/deliverCountryEvaluationForm.ts", "services/purgeCandidateAccount.ts", "scheduled/documentReminderJob.ts",
    ]) {
      expect(read(file), file).not.toContain("eq(agencyDossiers.email");
    }
  });

  it("l'import d'un dossier physique enregistre l'e-mail normalisé, et le 360 retrouve le compte sans tenir compte de la casse", () => {
    const admin = read("routers/admin.ts");
    expect(admin).toContain("email: normalizeAgencyEmail(input.email),");
    expect(admin).not.toContain("where(eq(candidates.email, dossier.email))");
    expect(read("services/seedCountryProcedureCase.ts")).not.toContain("where(eq(candidates.email, dossier.email))");
    // Message 360, étape, pièce demandée, relance : le compte du dossier est retrouvé même si l'e-mail a des majuscules
    // (sinon : e-mail seul, ni cloche ni messagerie dans l'espace client).
    for (const needle of ["eq(candidates.email, sourceRecord.email)", "eq(candidates.email, source.email)", "eq(candidates.email, agencyDossiers.email)"]) {
      expect(admin).not.toContain(needle);
    }
    expect(read("services/deliverDynamicRelance.ts")).not.toContain("eq(candidates.email, dossier.email)");
    expect(read("routers/unifiedRequests.ts")).not.toContain("eq(candidates.email, agencyDossier.email)");
  });

  it("Notifications et rattachement des dossiers 360 ne dépendent plus d'un dossier déjà rattaché", () => {
    const router = read("routers/caseTracking.ts");
    expect(router).toContain("linkOrphanCasesToCandidate(db,");
    expect(router).toContain("if (!ownedCases.length) return { cases: [], notifications, unreadNotifications };");
    const link = read("services/linkCandidateCases.ts");
    expect(link).toContain("isNull(cases.candidateId)");
  });
});
