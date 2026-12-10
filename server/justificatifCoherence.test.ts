import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCoherenceReport, coherenceBlockingMessage, diplomaLevels, documentCategory, parsePeriod, type CoherenceInput } from "../shared/justificatifCoherence";
import { extractedDocumentFacts } from "./services/justificatifCoherenceStore";

const today = new Date("2026-12-10T10:00:00Z");
const base = (overrides: Partial<CoherenceInput> = {}): CoherenceInput => ({
  account: { fullName: "Aïcha Nkolo Mballa", dateOfBirth: "1994-03-12" },
  evaluation: null,
  draft: null,
  documents: [],
  today,
  ...overrides,
});
const ids = (input: CoherenceInput) => buildCoherenceReport(input).items.map((item) => item.id);

describe("contrôle des justificatifs : classement des pièces", () => {
  it("le type enregistré prime, le nom du fichier sert pour « autre »", () => {
    expect(documentCategory({ type: "diplome", name: "scan.pdf" })).toBe("diploma");
    expect(documentCategory({ type: "autre", name: "Attestation de travail SABC.pdf" })).toBe("work");
    expect(documentCategory({ type: "other", name: "TCF_resultats_2025.pdf" })).toBe("language");
    expect(documentCategory({ type: "autre", name: "Licence_gestion.pdf" })).toBe("diploma");
    expect(documentCategory({ type: "employment_contract", name: "x.pdf" })).toBe("work");
  });
  it("niveaux de diplôme et périodes", () => {
    expect(diplomaLevels("Master en logistique").map((l) => l.key)).toEqual(["master"]);
    expect(diplomaLevels("BAC+3 gestion").map((l) => l.key)).toEqual(["licence"]);
    expect(parsePeriod("Magasinier — SABC (2018 – 2021)", today)).toMatchObject({ start: 2018 * 12, end: 2021 * 12 + 11, ongoing: false });
    expect(parsePeriod("Chef d'équipe (03/2021 - présent)", today)).toMatchObject({ start: 2021 * 12 + 2, ongoing: true });
    expect(parsePeriod("Agent (janv. 2019 – mars 2020)", today)).toMatchObject({ start: 2019 * 12, end: 2020 * 12 + 2 });
    expect(parsePeriod("Sans date", today)).toBeNull();
  });
});

describe("contrôle des justificatifs : déclaré ↔ déposé", () => {
  it("dossier cohérent : aucune alerte bloquante ni avertissement", () => {
    const report = buildCoherenceReport(base({
      evaluation: { diplomaTitle: "Licence en gestion", yearsOfExperience: "4", languageTestsTaken: "TCF B2" },
      draft: { experiences: ["Comptable — SABC (2021 – 2025)"], education: ["Licence en gestion (2017)"] },
      documents: [
        { type: "passeport", name: "passeport.pdf", status: "verified" },
        { type: "diplome", name: "Licence gestion.pdf", status: "verified" },
        { type: "autre", name: "Attestation de travail SABC.pdf", status: "uploaded" },
        { type: "language_test", name: "TCF.pdf", status: "approved" },
      ],
      passportIdentity: { surname: "NKOLO MBALLA", givenNames: "AÏCHA", dateOfBirth: "1994-03-12", expiryDate: "2030-01-01", plannedTravelDate: null },
    }));
    expect(report.counts).toEqual({ blocking: 0, warning: 0, info: 0 });
    expect(report.status).toBe("ok");
    expect(report.coverage.find((row) => row.category === "formation")?.state).toBe("verified");
    expect(report.coverage.find((row) => row.category === "experience")?.state).toBe("pending");
  });

  it("information déclarée sans justificatif : formation, expérience, test de langue, passeport", () => {
    const found = ids(base({ evaluation: { diplomaTitle: "Master logistique", yearsOfExperience: "6", languageTestsTaken: "IELTS 6.5" } }));
    expect(found).toEqual(expect.arrayContaining(["formation-justificatif-manquant", "experience-justificatif-manquant", "langues-test-manquant", "identite-passeport-manquant"]));
  });

  it("pièce déposée sans information correspondante", () => {
    const report = buildCoherenceReport(base({ documents: [{ type: "diplome", name: "BTS.pdf", status: "uploaded" }, { type: "language_test", name: "TEF.pdf", status: "uploaded" }] }));
    expect(report.items.filter((item) => item.kind === "orphan").map((item) => item.id)).toEqual(expect.arrayContaining(["formation-piece-sans-declaration", "langues-piece-sans-declaration"]));
    expect(report.coverage.find((row) => row.category === "formation")?.state).toBe("orphan");
  });

  it("identité : nom ou date de naissance différents du passeport = bloquant", () => {
    const report = buildCoherenceReport(base({ passportIdentity: { surname: "TCHOUA", givenNames: "MARIE", dateOfBirth: "1990-01-01", expiryDate: "2030-01-01", plannedTravelDate: null }, documents: [{ type: "passeport", name: "p.pdf", status: "verified" }] }));
    expect(report.status).toBe("blocking");
    expect(report.items.filter((item) => item.severity === "blocking").map((item) => item.id)).toEqual(["identite-passeport-name", "identite-passeport-dateOfBirth"]);
    expect(coherenceBlockingMessage(report)).toMatch(/2 incohérence\(s\) bloquante\(s\)/);
  });

  it("pièce expirée : passeport saisi ou date extraite au classement", () => {
    const expired = buildCoherenceReport(base({ passportIdentity: { surname: "NKOLO MBALLA", givenNames: "AÏCHA", dateOfBirth: "1994-03-12", expiryDate: "2026-01-01", plannedTravelDate: null }, documents: [{ type: "passeport", name: "p.pdf", status: "verified" }] }));
    expect(expired.items.find((item) => item.id === "identite-passeport-expire")?.severity).toBe("blocking");
    const extracted = buildCoherenceReport(base({ documents: [{ type: "national_id", name: "CNI.pdf", status: "approved", expiryDate: "2025-05-01" }, { type: "language_test", name: "TCF.pdf", status: "approved", issueDate: "2023-06-01" }] }));
    expect(extracted.items.map((item) => [item.id, item.severity])).toEqual(expect.arrayContaining([["piece-expiree-cni.pdf", "blocking"], ["langue-test-ancien-tcf.pdf", "warning"]]));
  });

  it("CV au nom d'une autre personne = bloquant ; passeport non saisi = non contrôlable", () => {
    const report = buildCoherenceReport(base({ cvOwner: { status: "mismatch", headerName: "Paul Etoa" }, documents: [{ type: "passeport", name: "p.pdf", status: "uploaded" }] }));
    expect(report.items.find((item) => item.id === "identite-cv-autre-nom")?.severity).toBe("blocking");
    expect(report.items.find((item) => item.id === "identite-passeport-non-saisi")?.kind).toBe("unverifiable");
  });

  it("dates d'emploi : chevauchement, fin future, écart avec les années déclarées, âge", () => {
    const found = ids(base({
      evaluation: { yearsOfExperience: "12" },
      draft: { experiences: ["Magasinier — A (2015 – 2020)", "Cariste — B (2018 – 2022)", "Agent — C (2023 – 2028)", "Vendeur — D (2004 – 2006)"] },
      documents: [{ type: "contrat", name: "c.pdf", status: "uploaded" }],
    }));
    expect(found).toEqual(expect.arrayContaining(["experience-chevauchement-0-1", "experience-annees-ecart"]));
    expect(found.some((id) => id.startsWith("experience-fin-future"))).toBe(true);
    expect(found.some((id) => id.startsWith("experience-age"))).toBe(true);
  });

  it("diplôme déclaré ≠ pièce (d'après le nom du fichier) et pièce refusée non remplacée", () => {
    const found = ids(base({ evaluation: { diplomaTitle: "Master en finance" }, documents: [{ type: "diplome", name: "Licence finance.pdf", status: "verified" }, { type: "autre", name: "Attestation de travail.pdf", status: "rejected" }] }));
    expect(found).toContain("formation-niveau-different");
    expect(found).toContain("piece-refusee-work");
  });

  it("pièce demandée au candidat non reçue", () => {
    const found = ids(base({ requested: [{ documentType: "casier_judiciaire", status: "pending" }, { documentType: "passeport", status: "approved" }] }));
    expect(found).toContain("piece-demandee-casier_judiciaire");
    expect(found).not.toContain("piece-demandee-passeport");
  });

  it("les alertes ne contiennent ni e-mail ni téléphone ni numéro de passeport", () => {
    const report = buildCoherenceReport(base({ passportIdentity: { surname: "TCHOUA", givenNames: "MARIE", dateOfBirth: "1990-01-01", expiryDate: "2026-01-01", plannedTravelDate: null }, documents: [{ type: "passeport", name: "p.pdf", status: "verified" }] }));
    const text = JSON.stringify(report);
    expect(text).not.toMatch(/@|\+237|\bAB\d{6}\b/);
    expect(report.limits.join(" ")).toMatch(/contenu des scans/);
  });

  it("dates extraites lues en JSON ou en texte", () => {
    expect(extractedDocumentFacts('{"expiryDate":"2025-01-01","holderName":"A B"}')).toEqual({ expiryDate: "2025-01-01", issueDate: null, holderName: "A B" });
    expect(extractedDocumentFacts({ issueDate: "2024-02-02" })).toMatchObject({ issueDate: "2024-02-02" });
    expect(extractedDocumentFacts("pas du json")).toEqual({});
  });
});

describe("contrôle des justificatifs : branchement", () => {
  const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
  it("la fiche et la transmission employeur exigent un motif pour lever une alerte bloquante", () => {
    const portal = read("server/routers/placementPortal.ts");
    expect(portal).toContain("coherence,");
    expect(portal.match(/assertCoherenceOrOverride\(/g)?.length).toBeGreaterThanOrEqual(3);
    expect(portal).toContain('code: "PRECONDITION_FAILED"');
    const card = read("client/src/components/AdminCandidateSummaryCard.tsx");
    expect(card).toContain("<JustificatifCoherencePanel report={coherence} />");
    expect(card).toContain("coherenceBlocked");
    expect(read("client/src/components/AdminPlacementPipeline.tsx")).toContain("submission-coherence-override");
  });
  it("le PDF employeur n'imprime jamais le contrôle", () => {
    expect(read("server/services/placementProfileSummary.ts")).not.toMatch(/coherence/i);
  });
});
