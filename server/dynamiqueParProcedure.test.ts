import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkRecordCoherence } from "../shared/dataCoherence";
import { TARIFF_KINDS, resolveOpeningFee, validateTariffs, type TariffEntry } from "../shared/openingFeeTariff";
import { DEFAULT_OPENING_FEE_XAF, WORK_VISA_OPENING_FEE_XAF } from "../shared/openingFee";
import { PROCEDURE_STAGE_LABELS, procedureStageLabel, silenceTargetDays } from "../shared/procedureStages";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("étapes du dossier propres à la procédure", () => {
  it("chaque procédure raconte sa propre étape « pièces », « traitement » et « transmis »", () => {
    for (const stage of ["documents", "traitement", "soumis"] as const) {
      const texts = TARIFF_KINDS.map((kind) => PROCEDURE_STAGE_LABELS[kind]![stage].fr);
      expect(new Set(texts).size).toBe(TARIFF_KINDS.length);
    }
  });
  it("travail ≠ études ≠ résidence ≠ e-Visa pour une même étape", () => {
    const label = (visa: string) => procedureStageLabel(`Canada · ${visa}`, "traitement", "fr");
    expect(label("Travail")).toContain("employeurs");
    expect(label("Études")).toContain("candidatures d'admission");
    expect(label("Canada RP")).toContain("résidence permanente");
    expect(label("e-Visa / autorisation électronique")).toContain("e-Visa");
    expect(new Set([label("Travail"), label("Études"), label("Canada RP"), label("Tourisme / visite")]).size).toBe(4);
  });
  it("bilingue, avec repli sur le libellé général pour une procédure inconnue ou une étape sans variante", () => {
    expect(procedureStageLabel("Canada · Travail", "soumis", "en")).toContain("Profile sent to partners");
    expect(procedureStageLabel(null, "traitement", "fr")).toBe("Dossier en traitement.");
    expect(procedureStageLabel("Canada · Études", "approuve", "fr")).toBe("Décision favorable enregistrée.");
    expect(procedureStageLabel("Canada · Études", "nouveau", "fr")).toContain("Pré-dossier");
  });
  it("aucune étape ne promet un résultat", () => {
    for (const labels of Object.values(PROCEDURE_STAGE_LABELS)) for (const entry of Object.values(labels!)) expect(`${entry.fr} ${entry.en}`).not.toMatch(/garanti|guarantee|assuré|sera obtenu/i);
  });
});

describe("délai de silence selon la procédure", () => {
  it("un e-Visa se suit de plus près, une attente chez des employeurs de moins près", () => {
    expect(silenceTargetDays("soumis", "Canada · e-Visa / autorisation électronique")).toBe(3);
    expect(silenceTargetDays("soumis", "Canada · Travail")).toBe(21);
    expect(silenceTargetDays("soumis", "Canada · Tourisme / visite")).toBe(10);
    expect(silenceTargetDays("documents", "France · Études")).toBe(7);
    expect(silenceTargetDays("approuve", "France · Études")).toBeNull();
    expect(silenceTargetDays("traitement", null)).toBe(10);
  });
});

describe("frais d'ouverture par pays et par procédure", () => {
  const grid: TariffEntry[] = [
    { country: "Canada", kind: "travail", amount: 120000 },
    { country: "Canada", kind: null, amount: 90000 },
    { country: null, kind: "etudes", amount: 70000 },
    { country: "Luxembourg", kind: "residence", amount: 110000 },
  ];
  it("le plus précis l'emporte : pays + procédure, puis pays, puis procédure, puis le défaut", () => {
    expect(resolveOpeningFee({ visaType: "Travail", destination: "Canada", tariffs: grid })).toEqual({ amount: 120000, source: "country_kind" });
    expect(resolveOpeningFee({ visaType: "Tourisme / visite", destination: "canada", tariffs: grid })).toEqual({ amount: 90000, source: "country" });
    expect(resolveOpeningFee({ visaType: "Études", destination: "France", tariffs: grid })).toEqual({ amount: 70000, source: "kind" });
    expect(resolveOpeningFee({ visaType: "Canada RP", destination: "Luxembourg", tariffs: grid })).toEqual({ amount: 110000, source: "country_kind" });
    expect(resolveOpeningFee({ visaType: "Travail", destination: "France", tariffs: grid })).toEqual({ amount: WORK_VISA_OPENING_FEE_XAF, source: "default" });
    expect(resolveOpeningFee({ visaType: "Tourisme / visite", destination: "France", tariffs: grid })).toEqual({ amount: DEFAULT_OPENING_FEE_XAF, source: "default" });
  });
  it("sans grille, rien ne change : montants par défaut historiques", () => {
    expect(resolveOpeningFee({ visaType: "Travail", destination: "Canada", tariffs: [] }).amount).toBe(WORK_VISA_OPENING_FEE_XAF);
    expect(resolveOpeningFee({ visaType: "Études", destination: "Canada", tariffs: [] }).amount).toBe(DEFAULT_OPENING_FEE_XAF);
  });
  it("une procédure inconnue ne reçoit jamais la ligne d'une autre procédure", () => {
    expect(resolveOpeningFee({ visaType: "", destination: "France", tariffs: grid }).source).toBe("default");
  });
  it("validation : montant borné, ligne non vide, pas de doublon", () => {
    expect(validateTariffs(grid)).toBeNull();
    expect(validateTariffs([{ country: "Canada", kind: null, amount: 500 }])).toMatch(/Montant invalide/);
    expect(validateTariffs([{ country: null, kind: null, amount: 50000 }])).toMatch(/pays, une procédure/);
    expect(validateTariffs([{ country: "Canada", kind: "travail", amount: 50000 }, { country: "canada", kind: "travail", amount: 60000 }])).toMatch(/une seule est possible/);
  });
  it("la grille décide du montant à la création du dossier et dans le reçu", () => {
    expect(read("./routers/application.ts")).toContain("const openingFee = await openingFeeFor(db, input.visaType, input.destination)");
    expect(read("./routers/application.ts")).toContain("paymentAmount: openingFee");
    expect(read("./services/paymentPackage.ts")).toContain("openingFeeFor(db, dossier.visaType, dossier.destination)");
    expect(read("./routers/adminCandidateManagement.ts")).toContain("resolveOpeningFee");
    expect(read("./routers/adminPaymentLedger.ts")).toContain("saveTariffs");
    expect(read("../client/src/components/AdminContractsReceiptsDesk.tsx")).toContain("AdminOpeningFeeTariffs");
  });
});

describe("cohérence selon la procédure", () => {
  it("projet travail sans expérience et projet d'études sans diplôme : information, jamais une règle d'éligibilité", () => {
    const work = checkRecordCoherence({ destinationCountry: "Canada", visaType: "canada_travail", projectType: "Travail" });
    expect(work.find((issue) => issue.code === "PROCEDURE_TRAVAIL_EXPERIENCE")).toMatchObject({ severity: "info", field: "yearsOfExperience" });
    const study = checkRecordCoherence({ destinationCountry: "France", visaType: "schengen_etude", projectType: "Études" });
    expect(study.find((issue) => issue.code === "PROCEDURE_ETUDES_DIPLOME")).toMatchObject({ severity: "info" });
    const visit = checkRecordCoherence({ destinationCountry: "France", visaType: "schengen_tourisme", projectType: "Tourisme / visite" });
    expect(visit.some((issue) => issue.code.startsWith("PROCEDURE_"))).toBe(false);
    const ok = checkRecordCoherence({ destinationCountry: "Canada", visaType: "canada_travail", projectType: "Travail", yearsOfExperience: "5 ans" });
    expect(ok.some((issue) => issue.code === "PROCEDURE_TRAVAIL_EXPERIENCE")).toBe(false);
  });
});

describe("branchements dynamiques", () => {
  it("l'espace client et le point d'étape affichent l'étape propre à la procédure", () => {
    expect(read("./routers/clientSpace.ts")).toContain("procedureStageLabel(procedure?.label ?? null, ctx.candidate.dossierStatus, language)");
    expect(read("./services/clientCommunication.ts")).toContain("procedureStageLabel(batchProcedures.get(row.id)?.label ?? null, row.status, language)");
    expect(read("./services/clientCommunication.ts")).toContain("silenceTargetDays(row.status, procedure)");
  });
});
