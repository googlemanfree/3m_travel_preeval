import { describe, expect, it } from "vitest";
import { isTestRecord, nextActionFor, pickNextToEvaluate } from "../shared/candidateListMeta";

describe("données de test dans la liste des candidatures", () => {
  it("reconnaît les enregistrements de test et de démonstration", () => {
    expect(isTestRecord({ fullName: "TEST E2E QA 2026", email: "x@gmail.com" })).toBe(true);
    expect(isTestRecord({ fullName: "Awa", email: "awa.test@example.com" })).toBe(true);
    expect(isTestRecord({ fullName: "Awa", email: "awa@societe.invalid" })).toBe(true);
    expect(isTestRecord({ fullName: "Awa", email: "e2e-run-12@gmail.com" })).toBe(true);
    expect(isTestRecord({ fullName: "Awa", email: "qa+2026@gmail.com" })).toBe(true);
  });
  it("ne prend pas de vrais candidats pour des tests", () => {
    for (const real of [{ fullName: "Moïse Fabrice", email: "fabrice@gmail.com" }, { fullName: "Attestation Fotso", email: "attest.fotso@yahoo.fr" }, { fullName: "KANMO FRANCOISE SIDONIE", email: "kanmo@outlook.com" }, { fullName: "Latest Quentin", email: "contest@gmail.com" }, { fullName: "", email: "" }]) expect(isTestRecord(real), real.fullName).toBe(false);
  });
});

describe("prochaine action d'une ligne", () => {
  it("dit quoi faire selon l'état", () => {
    expect(nextActionFor({ source: "compte", evaluated: false, cvReceived: true }).key).toBe("evaluate_cv");
    expect(nextActionFor({ source: "web", evaluated: false, cvReceived: false }).key).toBe("evaluate");
    expect(nextActionFor({ source: "evaluation", evaluated: false }).key).toBe("evaluate_account_free");
    expect(nextActionFor({ source: "compte", evaluated: true }).key).toBe("open_dossier");
    expect(nextActionFor({ source: "web", evaluated: true, paymentStatus: "non_paye" }).key).toBe("relaunch_payment");
    expect(nextActionFor({ source: "agence", evaluated: true, paymentStatus: "en_attente" }).key).toBe("validate_payment");
    expect(nextActionFor({ source: "web", evaluated: true, paymentStatus: "paye" }).key).toBe("follow");
  });
});

describe("évaluer en série", () => {
  const rows = [
    { id: "account_3", evaluated: false, cvReceived: false, source: "compte", createdAt: "2026-11-01" },
    { id: "online_9", evaluated: false, cvReceived: true, source: "web", createdAt: "2026-11-20" },
    { id: "agency_2", evaluated: false, cvReceived: true, source: "agence", createdAt: "2026-11-05" },
    { id: "online_1", evaluated: true, cvReceived: true, source: "web", createdAt: "2026-10-01" },
    { id: "evaluation_8", evaluated: false, cvReceived: true, source: "evaluation", createdAt: "2026-09-01" },
  ];
  it("prend d'abord les CV reçus, du plus ancien au plus récent, et ignore les évalués et les évaluations sans compte", () => {
    const first = pickNextToEvaluate(rows);
    expect(first.next?.id).toBe("agency_2");
    expect(first.remaining).toBe(3);
    expect(pickNextToEvaluate(rows, ["agency_2"]).next?.id).toBe("online_9");
    expect(pickNextToEvaluate(rows, ["agency_2", "online_9"]).next?.id).toBe("account_3");
    expect(pickNextToEvaluate(rows, ["agency_2", "online_9", "account_3"])).toEqual({ next: null, remaining: 0 });
  });
});
