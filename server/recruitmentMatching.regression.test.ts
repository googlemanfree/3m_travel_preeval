import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MATCH_MIN_SCORE,
  matchTokens,
  needItems,
  rankProfilesForNeed,
  requiredYears,
  scoreProfileForNeed,
  tokensMatch,
  type MatchNeed,
  type MatchProfile,
} from "../shared/recruitmentMatching";

const need = (overrides: Partial<MatchNeed> = {}): MatchNeed => ({
  title: "Soudeur TIG H/F",
  country: "Luxembourg",
  requiredSkills: "soudure TIG, lecture de plans; meulage",
  requiredQualifications: null,
  requiredExperience: "3 ans minimum",
  requiredLanguages: "français, allemand",
  foreignApplications: "yes",
  noLocalWorkAuth: "tbc",
  ...overrides,
});

const profile = (overrides: Partial<MatchProfile> = {}): MatchProfile => ({
  jobTitle: "Soudeuse",
  sector: "BTP",
  skills: ["Soudure TIG", "Lecture de plans", "Soudure MIG"],
  languages: ["Français", "Anglais"],
  destinations: ["Luxembourg", "Belgique"],
  experienceYears: 5,
  availability: "immediate",
  residenceCountry: "Cameroun",
  ...overrides,
});

describe("Mise en relation besoin ↔ CVthèque — score", () => {
  it("rapproche les formes d'un même métier sans accents ni mots vides", () => {
    expect(matchTokens("Soudeur TIG H/F")).toEqual(["soudeur", "tig"]);
    expect(tokensMatch("soudeur", "soudeuse")).toBe(true);
    expect(tokensMatch("infirmier", "infirmiere")).toBe(true);
    expect(tokensMatch("chauffeur", "chauffage")).toBe(false);
    expect(tokensMatch("tig", "mig")).toBe(false);
  });

  it("découpe les listes libres de l'employeur et lit le nombre d'années demandé", () => {
    expect(needItems("soudure TIG, lecture de plans; meulage et ébavurage")).toEqual(["soudure TIG", "lecture de plans", "meulage", "ébavurage"]);
    expect(requiredYears("3 ans minimum")).toBe(3);
    expect(requiredYears("débutant accepté")).toBeNull();
  });

  it("un profil du même métier, expérimenté et disponible obtient un score élevé avec des raisons lisibles", () => {
    const result = scoreProfileForNeed(need(), profile());
    expect(result.relevant).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(75);
    expect(result.reasons.join(" | ")).toContain("Métier proche du poste : Soudeuse");
    expect(result.reasons.join(" | ")).toContain("Compétences : 2 sur 3");
    expect(result.reasons.join(" | ")).toContain("Destination souhaitée : Luxembourg");
    expect(result.warnings.join(" | ")).toContain("allemand");
  });

  it("un profil d'un autre métier n'est jamais suggéré, même disponible et mobile", () => {
    const result = scoreProfileForNeed(need(), profile({ jobTitle: "Comptable", sector: "Finance", skills: ["Sage", "Fiscalité"] }));
    expect(result.relevant).toBe(false);
    expect(rankProfilesForNeed(need(), [profile({ jobTitle: "Comptable", sector: "Finance", skills: ["Sage"] })])).toHaveLength(0);
  });

  it("un critère absent du besoin ne pénalise pas : le score reste rapporté aux critères renseignés", () => {
    const minimal = need({ title: "Soudeur", requiredSkills: null, requiredExperience: null, requiredLanguages: null });
    expect(scoreProfileForNeed(minimal, profile()).score).toBe(100);
  });

  it("les déclarations de l'employeur sont des points de vigilance, jamais une exclusion automatique", () => {
    const result = scoreProfileForNeed(need({ noLocalWorkAuth: "no", foreignApplications: "no" }), profile());
    expect(result.relevant).toBe(true);
    expect(result.warnings.join(" | ")).toMatch(/autorisation de travail locale : à vérifier/);
    expect(result.warnings.join(" | ")).toMatch(/candidatures de l’étranger : à vérifier/);
  });

  it("classe les fiches pertinentes au-dessus du seuil, meilleures d'abord", () => {
    const strong = profile();
    const weaker = profile({ jobTitle: "Aide-soudeur", experienceYears: 1, languages: [], destinations: ["Canada"], availability: "later" });
    const unrelated = profile({ jobTitle: "Cuisinier", skills: ["Pâtisserie"], sector: "Restauration" });
    const ranked = rankProfilesForNeed(need(), [weaker, unrelated, strong]);
    expect(ranked[0].profile).toBe(strong);
    expect(ranked.every(({ match }) => match.score >= MATCH_MIN_SCORE && match.relevant)).toBe(true);
    expect(ranked.map(({ profile: p }) => p)).not.toContain(unrelated);
  });
});

describe("Mise en relation — garde-fous", () => {
  const read = (path: string) => readFileSync(resolve(import.meta.dirname, "..", path), "utf8");
  const shared = read("shared/recruitmentMatching.ts").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  const router = read("server/routers/recruitment.ts");

  it("le score ne lit aucune donnée d'identité (nom, nationalité, âge, photo, coordonnées) ni le diplôme", () => {
    expect(shared).not.toMatch(/fullName|nationality|birth|photo|email|phone|educationLevel/);
  });

  it("seules les fiches visibles en CVthèque sont examinées, et la vue employeur reste anonymisée", () => {
    const helper = router.slice(router.indexOf("async function suggestProfilesForNeed"), router.indexOf("export const recruitmentRouter"));
    expect(helper).toContain("visibleSelect(db).where(visibleWhere())");
    const employer = router.slice(router.indexOf("needSuggestions: publicProcedure"), router.indexOf("/** Décision de l'employeur"));
    expect(employer).toContain('requirePartnerPermission(db, account, "viewCvtheque")');
    expect(employer).toContain("eq(recruitmentNeeds.organizationId, organization.id)");
    expect(employer).not.toMatch(/candidate|warnings|cvthequeProfileId/);
  });
});
