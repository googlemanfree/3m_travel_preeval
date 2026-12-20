// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CRS_GRID_VERSION, CRS_SOURCE, CRS_TOTAL_MAX, computeCrsScore, highWageExperiencePoints, jobOfferPoints, labourMarketIntegration, type CrsProfile } from "../shared/crsScore";
import { improvementLevers } from "../client/src/lib/crsResultModel";
import CrsRecentRounds, { latestRoundPerCategory, lowestRecentThreshold } from "../client/src/components/CrsRecentRounds";
import CrsLowScoreRoutes from "../client/src/components/CrsLowScoreRoutes";
import { LATEST_INVITATION_ROUNDS } from "../client/src/data/crsHistoricalRounds";

afterEach(cleanup);
const read = (file: string) => readFileSync(join(process.cwd(), file), "utf-8");

const clb = (n: number) => ({ speaking: n, listening: n, reading: n, writing: n });
const profile = (patch: Partial<CrsProfile>): CrsProfile => ({
  age: 30, maritalStatus: "without_spouse", education: "bachelor_or_three_year", frenchClb: 0, englishClb: 0,
  canadianExperienceYears: 0, foreignExperienceYears: 0, hasTradeCertificate: false, canadianEducation: "none",
  hasSiblingInCanada: false, hasProvincialNomination: false, spouse: null, ...patch,
});
/** Profil avec langue saisie par compétence (même chemin que la calculatrice officielle). */
const withLanguages = (first: "english" | "french", firstClb: number, secondClb: number, patch: Partial<CrsProfile>): CrsProfile =>
  profile({
    firstOfficialLanguage: first,
    firstLanguageAbilities: clb(firstClb), secondLanguageAbilities: clb(secondClb),
    englishClb: first === "english" ? firstClb : secondClb, frenchClb: first === "french" ? firstClb : secondClb,
    ...patch,
  });

describe("version unique du barème", () => {
  it("une seule constante porte la date d'entrée en vigueur, la date de vérification et les phrases affichées", () => {
    expect(CRS_GRID_VERSION.effectiveFrom).toBe("2026-11-03");
    expect(CRS_GRID_VERSION.statement).toBe(`Barème IRCC en vigueur depuis le ${CRS_GRID_VERSION.effectiveFromLabel}, vérifié le ${CRS_GRID_VERSION.verifiedAtLabel}`);
    expect(CRS_SOURCE.verifiedAt).toBe(CRS_GRID_VERSION.verifiedAt);
    expect(new Date(CRS_GRID_VERSION.verifiedAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })).toBe(CRS_GRID_VERSION.verifiedAtLabel);
  });
  it("l'écran, le PDF et le message WhatsApp lisent cette constante", () => {
    expect(read("client/src/components/CrsOfficialCalculator.tsx")).toContain("CRS_GRID_VERSION.statement");
    expect(read("client/src/lib/crsPdf.ts")).toContain("CRS_GRID_VERSION.statement");
    expect(read("client/src/components/CrsOfficialCalculator.tsx")).toContain("CRS_GRID_VERSION.indicativeNotice");
  });
});

describe("barème du 3 novembre 2026 : points d'offre et de salaire élevé", () => {
  it("offre d'emploi : 100 / 70 / 50 / 0 ; aucun ancien palier de 50 ou 200 points", () => {
    expect([jobOfferPoints("2"), jobOfferPoints("1.5"), jobOfferPoints("1.3"), jobOfferPoints("none"), jobOfferPoints(undefined)]).toEqual([100, 70, 50, 0, 0]);
    for (const level of ["none", "1.3", "1.5", "2"] as const) expect([200]).not.toContain(jobOfferPoints(level));
  });
  it("salaire élevé après 12 mois d'expérience canadienne : 70 / 40 / 20 / 0", () => {
    expect([highWageExperiencePoints("2"), highWageExperiencePoints("1.5"), highWageExperiencePoints("1.3"), highWageExperiencePoints("none")]).toEqual([70, 40, 20, 0]);
  });
  it("facteur d'intégration : 150 au plus sans conjoint, 140 avec ; jamais la somme expérience + offre", () => {
    expect(labourMarketIntegration({ canadianExperienceYears: 5, highWageExperience: "2", jobOffer: "2" }, false).total).toBe(150);
    expect(labourMarketIntegration({ canadianExperienceYears: 5, highWageExperience: "2", jobOffer: "2" }, true).total).toBe(140);
    const both = labourMarketIntegration({ canadianExperienceYears: 1, highWageExperience: "none", jobOffer: "2" }, false);
    expect(both).toMatchObject({ total: 100, source: "job_offer" });
  });
  it("le total maximal reste 1 270", () => { expect(CRS_TOTAL_MAX).toBe(1270); });
});

describe("profils types (totaux calculés à la main depuis la grille officielle)", () => {
  it("A : 32 ans, maîtrise, anglais CLB 9, offre à 1,5 × = 473", () => {
    const b = computeCrsScore(withLanguages("english", 9, 0, { age: 32, education: "master_or_professional", jobOffer: "1.5" }));
    expect(b).toMatchObject({ age: 94, education: 135, firstLanguage: 124, secondLanguage: 0, labourMarketIntegration: 70, labourMarketSource: "job_offer", coreHumanCapital: 423, skillTransferability: 50, additionalPoints: 0, total: 473 });
  });
  it("B : 27 ans, licence, français NCLC 9 + anglais CLB 5, 2 ans au Canada = 511 (bonus français 50)", () => {
    const b = computeCrsScore(withLanguages("french", 9, 5, { age: 27, canadianExperienceYears: 2 }));
    expect(b).toMatchObject({ age: 110, education: 120, firstLanguage: 124, secondLanguage: 4, labourMarketIntegration: 53, coreHumanCapital: 411, frenchBonus: 50, skillTransferability: 50, total: 511 });
  });
  it("C : en couple, 35 ans, licence, anglais CLB 8, 3 ans au Canada à 1,3 × contre offre à 2 × : l'offre est retenue = 428", () => {
    const b = computeCrsScore(withLanguages("english", 8, 0, {
      age: 35, maritalStatus: "with_spouse", canadianExperienceYears: 3, highWageExperience: "1.3", jobOffer: "2",
      spouse: { education: "bachelor_or_three_year", firstLanguageClb: 7, canadianExperienceYears: 0 },
    }));
    expect(b).toMatchObject({ age: 70, education: 112, firstLanguage: 88, labourMarketIntegration: 100, labourMarketSource: "job_offer", coreHumanCapital: 370, spouseFactors: 20, skillTransferability: 38, total: 428 });
  });
  it("D : 41 ans, doctorat, anglais CLB 10, français NCLC 7, 5 ans à l'étranger = 487 (bonus français 50)", () => {
    const b = computeCrsScore(withLanguages("english", 10, 7, { age: 41, education: "doctoral", foreignExperienceYears: 5 }));
    expect(b).toMatchObject({ age: 39, education: 150, firstLanguage: 136, secondLanguage: 12, coreHumanCapital: 337, skillTransferability: 100, frenchBonus: 50, total: 487 });
  });
  it("E : 29 ans, diplôme de 2 ans, anglais CLB 7, 1 an au Canada à 2 ×, diplôme canadien + fratrie = 442", () => {
    const b = computeCrsScore(withLanguages("english", 7, 0, {
      age: 29, education: "two_year_postsecondary", canadianExperienceYears: 1, highWageExperience: "2", canadianEducation: "one_or_two_years", hasSiblingInCanada: true,
    }));
    expect(b).toMatchObject({ age: 110, education: 98, firstLanguage: 68, labourMarketIntegration: 110, labourMarketSource: "work", coreHumanCapital: 386, skillTransferability: 26, canadianEducationBonus: 15, siblingBonus: 15, additionalPoints: 30, total: 442 });
  });
  it("français avec anglais CLB 4 ou moins : bonus de 25 seulement", () => {
    const b = computeCrsScore(withLanguages("french", 8, 4, {}));
    expect(b.frenchBonus).toBe(25);
  });
});

describe("simulation « et si »", () => {
  const labels = (list: Array<{ label: string; gain: number }>) => list.map((entry) => entry.label).join(" | ");
  it("propose diplôme canadien, salaire élevé et conjoint, avec leur gain exact", () => {
    const p = withLanguages("english", 8, 0, {
      age: 29, maritalStatus: "with_spouse", canadianExperienceYears: 2,
      spouse: { education: "bachelor_or_three_year", firstLanguageClb: 5, canadianExperienceYears: 0 },
    });
    const current = computeCrsScore(p);
    const levers = improvementLevers(p, current);
    const diploma = levers.find((lever) => lever.label.startsWith("Obtenir un diplôme canadien"));
    expect(diploma?.gain).toBe(15);
    const highWage = levers.find((lever) => lever.label.includes("salaire élevé (au moins 2 fois"));
    expect(highWage?.gain).toBe(70);
    const spouse = levers.find((lever) => lever.label.startsWith("Votre conjoint"));
    expect(spouse?.gain).toBe(computeCrsScore({ ...p, spouse: { ...p.spouse!, firstLanguageClb: 9, firstLanguageAbilities: clb(9) } }).total - current.total);
    expect(spouse?.gain).toBeGreaterThan(0);
    expect(labels(levers)).not.toMatch(/garanti/i);
  });
  it("une offre d'emploi n'est proposée que si elle ferait réellement gagner des points", () => {
    const strongWork = profile({ canadianExperienceYears: 5, highWageExperience: "2", englishClb: 9, firstLanguageAbilities: clb(9), secondLanguageAbilities: clb(0), firstOfficialLanguage: "english" });
    expect(labels(improvementLevers(strongWork, computeCrsScore(strongWork)))).not.toContain("offre d’emploi valide");
    const noWork = profile({ englishClb: 9, firstLanguageAbilities: clb(9), secondLanguageAbilities: clb(0), firstOfficialLanguage: "english" });
    const offer = improvementLevers(noWork, computeCrsScore(noWork)).find((lever) => lever.label.includes("offre d’emploi valide"));
    expect(offer?.gain).toBe(100);
  });
});

describe("derniers tirages et autres voies", () => {
  it("un repère par catégorie, avec la date de chaque tirage issue du fichier des rondes", () => {
    const rounds = latestRoundPerCategory();
    expect(rounds.map((round) => round.category).sort()).toEqual(["cec", "provincial", "sante"]);
    render(<CrsRecentRounds score={500} />);
    for (const round of rounds) {
      const row = screen.getByTestId(`crs-round-${round.category}`);
      expect(row.textContent).toContain(round.date);
      expect(row.textContent).toContain(String(round.minScore));
    }
    expect(screen.getByTestId("crs-recent-rounds-note").textContent).toMatch(/Relevé le .*des tirages plus récents ont pu avoir lieu/);
  });
  it("le repère « autres voies » est le plus bas seuil hors PNP, et le bloc ne promet rien", () => {
    expect(lowestRecentThreshold()).toBe(Math.min(...latestRoundPerCategory().filter((round) => round.category !== "provincial").map((round) => round.minScore)));
    expect(LATEST_INVITATION_ROUNDS.length).toBeGreaterThan(0);
    render(<CrsLowScoreRoutes />);
    const bloc = screen.getByTestId("crs-low-score-routes").textContent ?? "";
    expect(bloc).toContain("Programmes provinciaux");
    expect(bloc).toContain("Études au Canada");
    expect(bloc).toContain("Mobilité francophone");
    expect(bloc).toMatch(/Aucune de ces voies ne garantit/);
  });
  it("la calculatrice n'affiche le bloc « autres voies » que sous le repère, et garde l'évaluation complète", () => {
    const source = read("client/src/components/CrsOfficialCalculator.tsx");
    expect(source).toContain("breakdown.total < lowestRecentThreshold()");
    expect(source).toContain('data-testid="crs-evaluation-cta"');
    expect(read("client/src/pages/CanadaCrsPage.tsx")).toContain("<CrsRecentRounds />");
  });
});

describe("questions conditionnelles", () => {
  it("la note « un seul des deux compte » n'apparaît que si offre et expérience canadienne coexistent", () => {
    const source = read("client/src/components/CrsQuestions.tsx");
    expect(source).toContain('answers.jobOffer === "yes" && Number(answers.canadianWorkYears || 0) > 0');
    expect(source).toContain("Un seul des deux compte.");
    expect(read("shared/crsOfficialAnswers.ts")).toContain("const askHighWage = Number(a.canadianWorkYears) >= 1;");
  });
});

describe("PDF du résultat : papier à en-tête officiel", () => {
  it("applique le papier à en-tête de l'agence, la date du barème, les derniers tirages et l'avertissement", async () => {
    const { buildCrsPdf } = await import("../client/src/lib/crsPdf");
    const b = computeCrsScore(withLanguages("english", 9, 0, { age: 30, education: "master_or_professional" }));
    const doc = await buildCrsPdf({ breakdown: b, withSpouse: false, levers: improvementLevers(withLanguages("english", 9, 0, { age: 30, education: "master_or_professional" }), b), generatedAt: new Date("2026-12-03T10:00:00Z") });
    const raw = doc.output();
    expect(raw).toContain("ESTIMATION DU SCORE CRS");
    expect(raw).toContain("Immigration Canada");
    expect(raw).toContain(CRS_GRID_VERSION.statement);
    expect(raw).toContain("Derniers tirages");
    expect(raw).toContain("Estimation indicative");
    // Le papier à en-tête est peint (bandeaux JPEG) sur chaque page, y compris le pied de page.
    expect(raw).toMatch(/\/Subtype\s*\/Image/);
    expect((raw.match(/\/Subtype\s*\/Image/g) ?? []).length).toBeGreaterThanOrEqual(2);
    // Le grand aplat bleu fait maison a disparu : il ne doit plus être dessiné à la place du papier à en-tête.
    expect(read("client/src/lib/crsPdf.ts")).not.toContain("doc.rect(0, 0, width, 38");
    expect(read("client/src/lib/crsPdf.ts")).toContain("applyLetterhead(doc, letterhead)");
  });
});
