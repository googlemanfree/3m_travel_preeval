import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SCHENGEN_C_FEE, SCHENGEN_C_FEE_LABEL, isOfficialAmountComplete, isVerificationStale } from "../shared/officialFees";
import { VERIFIED_PROCEDURE_FEES } from "../client/src/data/verifiedProcedureFees";

const read = (path: string) => readFileSync(path, "utf8");

describe("montants officiels : date de vérification et source", () => {
  it("les frais du visa Schengen C sont ceux en vigueur depuis le 11 juin 2024, avec date et source", () => {
    expect(SCHENGEN_C_FEE.amountEur).toBe(90);
    expect(SCHENGEN_C_FEE.childEur).toBe(45);
    expect(SCHENGEN_C_FEE.effectiveFrom).toBe("2024-06-11");
    expect(isOfficialAmountComplete(SCHENGEN_C_FEE)).toBe(true);
  });
  it("un montant officiel sans date, sans source ou avec une source non sécurisée est refusé", () => {
    expect(isOfficialAmountComplete({ verifiedOn: "", sourceLabel: "x", sourceUrl: "https://x.test" })).toBe(false);
    expect(isOfficialAmountComplete({ verifiedOn: "2026-12-01", sourceLabel: " ", sourceUrl: "https://x.test" })).toBe(false);
    expect(isOfficialAmountComplete({ verifiedOn: "2026-12-01", sourceLabel: "x", sourceUrl: "http://x.test" })).toBe(false);
  });
  it("une vérification de plus de 6 mois est signalée comme ancienne", () => {
    expect(isVerificationStale("2026-12-01", new Date("2027-05-31T00:00:00Z"))).toBe(false);
    expect(isVerificationStale("2026-12-01", new Date("2027-06-02T00:00:00Z"))).toBe(true);
    expect(isVerificationStale("n'importe quoi")).toBe(true);
  });
  it("aucune fiche n'affiche plus 80 EUR comme frais du visa Schengen C", () => {
    for (const file of ["client/src/data/procedures107Complete.ts", "client/src/data/verifiedProcedureFees.ts", "client/src/data/institutionalProcedureSources.ts", "client/src/components/ProcedureDetailModal.tsx"]) {
      expect(read(file), file).not.toMatch(/80 EUR \((visa )?Schengen C/);
      expect(read(file), file).not.toMatch(/barème UE : 80 EUR/);
    }
    const fees = Object.values(VERIFIED_PROCEDURE_FEES);
    const schengen = fees.filter((fee) => /^\d+ EUR \((visa )?Schengen C/.test(fee.costLabel));
    expect(schengen.length).toBeGreaterThanOrEqual(3);
    for (const fee of schengen) expect(fee.costLabel).toBe(SCHENGEN_C_FEE_LABEL);
  });
  it("la taxe luxembourgeoise de 80 EUR reste décrite comme une taxe de titre de séjour, distincte du visa", () => {
    expect(VERIFIED_PROCEDURE_FEES["luxembourg-travail"].costLabel).toContain("taxe du titre de séjour : 80 EUR");
    expect(VERIFIED_PROCEDURE_FEES["luxembourg-travail"].costLabel).toContain("90 EUR");
  });
});
