/**
 * Calcul du score CRS (Comprehensive Ranking System) d'Entrée express, fidèle à la grille officielle d'IRCC EN VIGUEUR
 * DEPUIS LE 3 NOVEMBRE 2026, relue sur canada.ca le 2026-11-18 et recoupée avec l'outil officiel « Vérifiez votre note »
 * (les résultats de l'outil servent de cas de référence dans les tests) :
 *  - https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/check-score/crs-criteria.html
 *  - https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/changes.html
 *  - https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/check-score.html
 * Ce qui a changé le 3 novembre 2026 : la note est désormais sur 1 270 ; l'expérience de travail canadienne devient le « facteur
 * d'intégration au marché du travail » (durée + points de profession à salaire élevé), ou, à la place, une offre d'emploi
 * valide dans une profession à salaire élevé (jamais les deux : IRCC retient le plus avantageux). Aucune EIMT n'est requise.
 * Rien ici n'est un chiffre estimé ou arrondi « à vue d'œil » : une valeur absente de la grille officielle n'est jamais
 * complétée par une supposition.
 */

export type MaritalStatus = "with_spouse" | "without_spouse";
export type EducationLevel = "less_than_secondary" | "secondary" | "one_year_postsecondary" | "two_year_postsecondary" | "bachelor_or_three_year" | "two_or_more_credentials" | "master_or_professional" | "doctoral";
export type ExperienceYears = 0 | 1 | 2 | 3 | 4 | 5;
export type CanadianEducationLevel = "none" | "one_or_two_years" | "three_years_or_more";

/** Niveau de rémunération d'une profession à salaire élevé (rapport au salaire médian moyen) : 1,3 ×, 1,5 × ou 2 ×. */
export type HighWageLevel = "none" | "1.3" | "1.5" | "2";

export type SpouseProfile = {
  education: EducationLevel;
  /** CLB de la première langue officielle du conjoint, appliqué uniformément à l'oral, l'écrit, la lecture et l'écoute. */
  firstLanguageClb: number;
  /** Niveaux CLB par compétence du conjoint (prioritaires sur `firstLanguageClb` quand ils sont fournis). */
  firstLanguageAbilities?: LanguageAbilities;
  canadianExperienceYears: ExperienceYears;
};

export type LanguageAbilities = {
  reading: number;
  writing: number;
  listening: number;
  speaking: number;
};

export type CrsProfile = {
  age: number;
  maritalStatus: MaritalStatus;
  education: EducationLevel;
  /** CLB en français, appliqué uniformément aux quatre compétences (simplification affichée à l'utilisateur : le vrai test peut varier par compétence). */
  frenchClb: number;
  /** CLB en anglais, même simplification. */
  englishClb: number;
  /** Niveaux CLB/NCLC distincts pour la première langue officielle. */
  firstLanguageAbilities?: LanguageAbilities;
  /** Niveaux CLB/NCLC distincts pour la deuxième langue officielle. */
  secondLanguageAbilities?: LanguageAbilities;
  firstOfficialLanguage?: "english" | "french";
  canadianExperienceYears: ExperienceYears;
  /** Au moins 12 mois d'expérience canadienne dans des professions à salaire élevé, au niveau le plus favorable atteint (facteur d'intégration au marché du travail). */
  highWageExperience?: HighWageLevel;
  /** Offre d'emploi valide dans une profession à salaire élevé, selon son niveau ; retenue seulement si elle vaut plus que l'expérience canadienne. */
  jobOffer?: HighWageLevel;
  /** Expérience professionnelle ACQUISE HORS DU CANADA, pour la transférabilité des compétences (jamais comptée comme expérience canadienne). */
  foreignExperienceYears: ExperienceYears;
  hasTradeCertificate: boolean;
  canadianEducation: CanadianEducationLevel;
  hasSiblingInCanada: boolean;
  hasProvincialNomination: boolean;
  spouse: SpouseProfile | null;
};

export type CrsBreakdown = {
  age: number;
  education: number;
  firstLanguage: number;
  secondLanguage: number;
  /** Points de durée de l'expérience canadienne (« work-length ») : une des composantes du facteur d'intégration au marché du travail. */
  canadianExperience: number;
  /** Points supplémentaires pour au moins 12 mois dans des professions à salaire élevé (70 / 40 / 20). */
  highWageExperience: number;
  /** Points de l'offre d'emploi à salaire élevé (100 / 70 / 50), même s'ils n'ont pas été retenus. */
  jobOfferPoints: number;
  /** Facteur d'intégration au marché du travail : le plus élevé entre (durée + salaire élevé) et l'offre d'emploi. */
  labourMarketIntegration: number;
  labourMarketSource: "work" | "job_offer" | "none";
  coreHumanCapital: number;
  coreHumanCapitalMax: number;
  spouseEducation: number;
  spouseLanguage: number;
  spouseExperience: number;
  spouseFactors: number;
  transferabilityEducationLanguage: number;
  transferabilityEducationExperience: number;
  transferabilityForeignExperienceLanguage: number;
  transferabilityForeignExperienceCanadianExperience: number;
  transferabilityCertificate: number;
  /** Sous-total « études » (langue + expérience canadienne), plafonné à 50 comme dans la grille. */
  transferabilityEducation: number;
  /** Sous-total « expérience étrangère » (langue + expérience canadienne), plafonné à 50. */
  transferabilityForeignExperience: number;
  skillTransferability: number;
  canadianEducationBonus: number;
  frenchBonus: number;
  siblingBonus: number;
  provincialNomination: number;
  additionalPoints: number;
  total: number;
};

const cap = (value: number, max: number): number => Math.max(0, Math.min(max, value));

// ─── Facteurs de base (capital humain) ────────────────────────────────────────────────────────────────────────────

const AGE_TABLE: Array<{ age: number; withSpouse: number; withoutSpouse: number }> = [
  { age: 17, withSpouse: 0, withoutSpouse: 0 },
  { age: 18, withSpouse: 90, withoutSpouse: 99 },
  { age: 19, withSpouse: 95, withoutSpouse: 105 },
  { age: 20, withSpouse: 100, withoutSpouse: 110 },
  { age: 29, withSpouse: 100, withoutSpouse: 110 },
  { age: 30, withSpouse: 95, withoutSpouse: 105 },
  { age: 31, withSpouse: 90, withoutSpouse: 99 },
  { age: 32, withSpouse: 85, withoutSpouse: 94 },
  { age: 33, withSpouse: 80, withoutSpouse: 88 },
  { age: 34, withSpouse: 75, withoutSpouse: 83 },
  { age: 35, withSpouse: 70, withoutSpouse: 77 },
  { age: 36, withSpouse: 65, withoutSpouse: 72 },
  { age: 37, withSpouse: 60, withoutSpouse: 66 },
  { age: 38, withSpouse: 55, withoutSpouse: 61 },
  { age: 39, withSpouse: 50, withoutSpouse: 55 },
  { age: 40, withSpouse: 45, withoutSpouse: 50 },
  { age: 41, withSpouse: 35, withoutSpouse: 39 },
  { age: 42, withSpouse: 25, withoutSpouse: 28 },
  { age: 43, withSpouse: 15, withoutSpouse: 17 },
  { age: 44, withSpouse: 5, withoutSpouse: 6 },
  { age: 45, withSpouse: 0, withoutSpouse: 0 },
];

/** Table triée par âge croissant : au-delà de 20-29 (points constants), on prend la première ligne à l'âge ou en dessous. */
export function agePoints(rawAge: number, withSpouse: boolean): number {
  if (!Number.isFinite(rawAge)) return 0;
  const age = Math.floor(rawAge);
  if (age <= 17) return 0;
  if (age >= 45) return 0;
  const row = [...AGE_TABLE].reverse().find((entry) => age >= entry.age);
  return row ? (withSpouse ? row.withSpouse : row.withoutSpouse) : 0;
}

const EDUCATION_TABLE: Record<EducationLevel, { withSpouse: number; withoutSpouse: number }> = {
  less_than_secondary: { withSpouse: 0, withoutSpouse: 0 },
  secondary: { withSpouse: 28, withoutSpouse: 30 },
  one_year_postsecondary: { withSpouse: 84, withoutSpouse: 90 },
  two_year_postsecondary: { withSpouse: 91, withoutSpouse: 98 },
  bachelor_or_three_year: { withSpouse: 112, withoutSpouse: 120 },
  two_or_more_credentials: { withSpouse: 119, withoutSpouse: 128 },
  master_or_professional: { withSpouse: 126, withoutSpouse: 135 },
  doctoral: { withSpouse: 140, withoutSpouse: 150 },
};

export function educationPoints(level: EducationLevel, withSpouse: boolean): number {
  const row = EDUCATION_TABLE[level];
  return withSpouse ? row.withSpouse : row.withoutSpouse;
}

/** CLB → points pour une compétence (lecture, écriture, écoute OU expression orale), première langue officielle. */
const FIRST_LANGUAGE_PER_ABILITY: Array<{ minClb: number; withSpouse: number; withoutSpouse: number }> = [
  { minClb: 10, withSpouse: 32, withoutSpouse: 34 },
  { minClb: 9, withSpouse: 29, withoutSpouse: 31 },
  { minClb: 8, withSpouse: 22, withoutSpouse: 23 },
  { minClb: 7, withSpouse: 16, withoutSpouse: 17 },
  { minClb: 6, withSpouse: 8, withoutSpouse: 9 },
  { minClb: 4, withSpouse: 6, withoutSpouse: 6 },
  { minClb: 0, withSpouse: 0, withoutSpouse: 0 },
];

/** Points pour UNE compétence de la première langue officielle. */
export function firstLanguageAbilityPoints(clb: number, withSpouse: boolean): number {
  const row = FIRST_LANGUAGE_PER_ABILITY.find((entry) => clb >= entry.minClb) ?? FIRST_LANGUAGE_PER_ABILITY.at(-1)!;
  return withSpouse ? row.withSpouse : row.withoutSpouse;
}

/** Total sur les quatre compétences (simplification : même CLB appliqué aux quatre), plafonné par la grille officielle. */
export function firstLanguagePoints(clb: number, withSpouse: boolean): number {
  return cap(firstLanguageAbilityPoints(clb, withSpouse) * 4, withSpouse ? 128 : 136);
}

export function firstLanguagePointsByAbility(abilities: LanguageAbilities, withSpouse: boolean): number {
  return cap(Object.values(abilities).reduce((total, clb) => total + firstLanguageAbilityPoints(clb, withSpouse), 0), withSpouse ? 128 : 136);
}

const SECOND_LANGUAGE_PER_ABILITY: Array<{ minClb: number; points: number }> = [
  { minClb: 9, points: 6 },
  { minClb: 7, points: 3 },
  { minClb: 5, points: 1 },
  { minClb: 0, points: 0 },
];

export function secondLanguageAbilityPoints(clb: number): number {
  const row = SECOND_LANGUAGE_PER_ABILITY.find((entry) => clb >= entry.minClb) ?? SECOND_LANGUAGE_PER_ABILITY.at(-1)!;
  return row.points;
}

export function secondLanguagePoints(clb: number, withSpouse: boolean): number {
  return cap(secondLanguageAbilityPoints(clb) * 4, withSpouse ? 22 : 24);
}

export function secondLanguagePointsByAbility(abilities: LanguageAbilities, withSpouse: boolean): number {
  return cap(Object.values(abilities).reduce((total, clb) => total + secondLanguageAbilityPoints(clb), 0), withSpouse ? 22 : 24);
}

const CANADIAN_EXPERIENCE_TABLE: Record<ExperienceYears, { withSpouse: number; withoutSpouse: number }> = {
  0: { withSpouse: 0, withoutSpouse: 0 },
  1: { withSpouse: 35, withoutSpouse: 40 },
  2: { withSpouse: 46, withoutSpouse: 53 },
  3: { withSpouse: 56, withoutSpouse: 64 },
  4: { withSpouse: 63, withoutSpouse: 72 },
  5: { withSpouse: 70, withoutSpouse: 80 },
};

export function canadianExperiencePoints(years: ExperienceYears, withSpouse: boolean): number {
  const row = CANADIAN_EXPERIENCE_TABLE[years];
  return withSpouse ? row.withSpouse : row.withoutSpouse;
}

// ─── Facteur d'intégration au marché du travail (nouveau le 3 novembre 2026) ──────────────────────────────────────

/** Points de profession à salaire élevé : au moins 12 mois à ≥ 2 × / 1,5 × / 1,3 × le salaire médian moyen. Identiques avec ou sans conjoint. */
const HIGH_WAGE_EXPERIENCE_POINTS: Record<HighWageLevel, number> = { none: 0, "1.3": 20, "1.5": 40, "2": 70 };
/** Offre d'emploi valide dans une profession à salaire élevé. Identique avec ou sans conjoint. */
const JOB_OFFER_POINTS: Record<HighWageLevel, number> = { none: 0, "1.3": 50, "1.5": 70, "2": 100 };

export const highWageExperiencePoints = (level: HighWageLevel | undefined): number => HIGH_WAGE_EXPERIENCE_POINTS[level ?? "none"] ?? 0;
export const jobOfferPoints = (level: HighWageLevel | undefined): number => JOB_OFFER_POINTS[level ?? "none"] ?? 0;

/**
 * Facteur d'intégration au marché du travail : IRCC compare les points de l'expérience canadienne (durée + salaire élevé, max 140 avec
 * conjoint / 150 sans) et ceux d'une offre d'emploi valide (max 100) et retient le plus élevé — jamais la somme.
 */
export function labourMarketIntegration(profile: Pick<CrsProfile, "canadianExperienceYears" | "highWageExperience" | "jobOffer">, withSpouse: boolean): { workLength: number; highWage: number; jobOffer: number; total: number; source: "work" | "job_offer" | "none" } {
  const workLength = canadianExperiencePoints(profile.canadianExperienceYears, withSpouse);
  const highWage = highWageExperiencePoints(profile.highWageExperience);
  const jobOffer = jobOfferPoints(profile.jobOffer);
  const work = workLength + highWage;
  if (jobOffer > work) return { workLength, highWage, jobOffer, total: jobOffer, source: "job_offer" };
  return { workLength, highWage, jobOffer, total: work, source: work > 0 ? "work" : "none" };
}

// ─── Facteurs du conjoint (max 40, seulement si maritalStatus = with_spouse) ─────────────────────────────────────

const SPOUSE_EDUCATION_TABLE: Record<EducationLevel, number> = {
  less_than_secondary: 0,
  secondary: 2,
  one_year_postsecondary: 6,
  two_year_postsecondary: 7,
  bachelor_or_three_year: 8,
  two_or_more_credentials: 9,
  master_or_professional: 10,
  doctoral: 10,
};

const SPOUSE_LANGUAGE_PER_ABILITY: Array<{ minClb: number; points: number }> = [
  { minClb: 9, points: 5 },
  { minClb: 7, points: 3 },
  { minClb: 5, points: 1 },
  { minClb: 0, points: 0 },
];

const SPOUSE_EXPERIENCE_TABLE: Record<ExperienceYears, number> = { 0: 0, 1: 5, 2: 7, 3: 8, 4: 9, 5: 10 };

export function spouseFactorPoints(spouse: SpouseProfile | null): { education: number; language: number; experience: number; total: number } {
  if (!spouse) return { education: 0, language: 0, experience: 0, total: 0 };
  const education = SPOUSE_EDUCATION_TABLE[spouse.education];
  const spouseAbilityPoints = (clb: number) => (SPOUSE_LANGUAGE_PER_ABILITY.find((entry) => clb >= entry.minClb) ?? SPOUSE_LANGUAGE_PER_ABILITY.at(-1)!).points;
  const language = spouse.firstLanguageAbilities
    ? cap(Object.values(spouse.firstLanguageAbilities).reduce((total, clb) => total + spouseAbilityPoints(clb), 0), 20)
    : cap(spouseAbilityPoints(spouse.firstLanguageClb) * 4, 20);
  const experience = SPOUSE_EXPERIENCE_TABLE[spouse.canadianExperienceYears];
  return { education, language, experience, total: cap(education + language + experience, 40) };
}

// ─── Transférabilité des compétences (max 100 au total, identique avec ou sans conjoint) ────────────────────────

/**
 * Grille IRCC : « diplôme postsecondaire d'un an ou plus » (une licence seule en fait partie) = 13 / 25 ; « deux diplômes ou plus dont un de trois ans
 * ou plus », maîtrise ou diplôme professionnel, doctorat = 25 / 50. Vérifié sur l'outil officiel : licence seule + CLB 9 = 25, non 50.
 */
const HIGH_TRANSFERABILITY_EDUCATION = new Set<EducationLevel>(["two_or_more_credentials", "master_or_professional", "doctoral"]);
const isPostSecondaryOneOrTwoYears = (level: EducationLevel) => level === "one_year_postsecondary" || level === "two_year_postsecondary" || level === "bachelor_or_three_year";

/** Éducation + bonne maîtrise linguistique (CLB 7+ requis pour tout point ; CLB 9+ sur les quatre compétences double le montant). */
export function transferabilityEducationLanguage(education: EducationLevel, bestClb: number): number {
  if (bestClb < 7) return 0;
  if (education === "less_than_secondary" || education === "secondary") return 0;
  const high = bestClb >= 9;
  if (isPostSecondaryOneOrTwoYears(education)) return high ? 25 : 13;
  if (HIGH_TRANSFERABILITY_EDUCATION.has(education)) return high ? 50 : 25;
  return 0;
}

/** Éducation + expérience canadienne (1 an ou 2 ans et plus). */
export function transferabilityEducationExperience(education: EducationLevel, canadianExperienceYears: ExperienceYears): number {
  if (canadianExperienceYears < 1) return 0;
  if (education === "less_than_secondary" || education === "secondary") return 0;
  const high = canadianExperienceYears >= 2;
  if (isPostSecondaryOneOrTwoYears(education)) return high ? 25 : 13;
  if (HIGH_TRANSFERABILITY_EDUCATION.has(education)) return high ? 50 : 25;
  return 0;
}

/** Expérience étrangère + bonne maîtrise linguistique. */
export function transferabilityForeignExperienceLanguage(foreignExperienceYears: ExperienceYears, bestClb: number): number {
  if (bestClb < 7 || foreignExperienceYears < 1) return 0;
  const high = bestClb >= 9;
  return foreignExperienceYears >= 3 ? (high ? 50 : 25) : high ? 25 : 13;
}

/** Expérience étrangère + expérience canadienne. */
export function transferabilityForeignExperienceCanadianExperience(foreignExperienceYears: ExperienceYears, canadianExperienceYears: ExperienceYears): number {
  if (canadianExperienceYears < 1 || foreignExperienceYears < 1) return 0;
  const high = canadianExperienceYears >= 2;
  return foreignExperienceYears >= 3 ? (high ? 50 : 25) : high ? 25 : 13;
}

/** Certificat de qualification (métier réglementé) + maîtrise linguistique. */
export function transferabilityCertificate(hasTradeCertificate: boolean, bestClb: number): number {
  if (!hasTradeCertificate || bestClb < 5) return 0;
  return bestClb >= 7 ? 50 : 25;
}

export type SkillTransferability = { educationLanguage: number; educationExperience: number; foreignExperienceLanguage: number; foreignExperienceCanadianExperience: number; certificate: number; education: number; foreignExperience: number; total: number };

export function skillTransferabilityPoints(profile: Pick<CrsProfile, "education" | "frenchClb" | "englishClb" | "canadianExperienceYears" | "foreignExperienceYears" | "hasTradeCertificate"> & Pick<CrsProfile, "firstLanguageAbilities">): SkillTransferability {
  const bestClb = profile.firstLanguageAbilities
    ? Math.min(...Object.values(profile.firstLanguageAbilities))
    : Math.max(profile.frenchClb, profile.englishClb);
  const educationLanguage = cap(transferabilityEducationLanguage(profile.education, bestClb), 50);
  const educationExperience = cap(transferabilityEducationExperience(profile.education, profile.canadianExperienceYears), 50);
  const foreignExperienceLanguage = cap(transferabilityForeignExperienceLanguage(profile.foreignExperienceYears, bestClb), 50);
  const foreignExperienceCanadianExperience = cap(transferabilityForeignExperienceCanadianExperience(profile.foreignExperienceYears, profile.canadianExperienceYears), 50);
  const certificate = cap(transferabilityCertificate(profile.hasTradeCertificate, bestClb), 50);
  // Plafonds de la grille : « études » et « expérience étrangère » valent chacune 50 au plus (langue + expérience canadienne confondues), le total 100.
  const education = cap(educationLanguage + educationExperience, 50);
  const foreignExperience = cap(foreignExperienceLanguage + foreignExperienceCanadianExperience, 50);
  const total = cap(education + foreignExperience + certificate, 100);
  return { educationLanguage, educationExperience, foreignExperienceLanguage, foreignExperienceCanadianExperience, certificate, education, foreignExperience, total };
}

// ─── Points additionnels (max 600, dominé par la nomination provinciale) ─────────────────────────────────────────

const CANADIAN_EDUCATION_BONUS: Record<CanadianEducationLevel, number> = { none: 0, one_or_two_years: 15, three_years_or_more: 30 };

/** Bonus francophone : NCLC/CLB 7+ dans les deux langues officielles double le bonus (50 au lieu de 25). Jamais estimé : dérivé des CLB saisis. */
export function frenchBonusPoints(frenchClb: number, englishClb: number): number {
  if (frenchClb < 7) return 0;
  return englishClb >= 5 ? 50 : 25;
}

export function frenchBonusPointsByAbility(french: LanguageAbilities, english: LanguageAbilities): number {
  if (!Object.values(french).every((clb) => clb >= 7)) return 0;
  return Object.values(english).every((clb) => clb >= 5) ? 50 : 25;
}

export function computeCrsScore(profile: CrsProfile): CrsBreakdown {
  const withSpouse = profile.maritalStatus === "with_spouse" && Boolean(profile.spouse);
  const age = agePoints(profile.age, withSpouse);
  const education = educationPoints(profile.education, withSpouse);
  const firstLanguage = profile.firstLanguageAbilities
    ? firstLanguagePointsByAbility(profile.firstLanguageAbilities, withSpouse)
    : firstLanguagePoints(Math.max(profile.frenchClb, profile.englishClb), withSpouse);
  const secondLanguage = profile.secondLanguageAbilities
    ? secondLanguagePointsByAbility(profile.secondLanguageAbilities, withSpouse)
    : secondLanguagePoints(Math.min(profile.frenchClb, profile.englishClb), withSpouse);
  const labour = labourMarketIntegration(profile, withSpouse);
  const canadianExperience = labour.workLength;
  const coreHumanCapitalMax = withSpouse ? CRS_CORE_MAX_WITH_SPOUSE : CRS_CORE_MAX_WITHOUT_SPOUSE;
  const coreHumanCapital = cap(age + education + firstLanguage + secondLanguage + labour.total, coreHumanCapitalMax);

  const spouse = spouseFactorPoints(withSpouse ? profile.spouse : null);
  const transferability = skillTransferabilityPoints(profile);
  const canadianEducationBonus = CANADIAN_EDUCATION_BONUS[profile.canadianEducation];
  const frenchBonus = profile.firstLanguageAbilities && profile.secondLanguageAbilities && profile.firstOfficialLanguage
    ? profile.firstOfficialLanguage === "french"
      ? frenchBonusPointsByAbility(profile.firstLanguageAbilities, profile.secondLanguageAbilities)
      : frenchBonusPointsByAbility(profile.secondLanguageAbilities, profile.firstLanguageAbilities)
    : frenchBonusPoints(profile.frenchClb, profile.englishClb);
  const siblingBonus = profile.hasSiblingInCanada ? 15 : 0;
  const provincialNomination = profile.hasProvincialNomination ? 600 : 0;
  // « Points supplémentaires (jusqu'à un maximum de 600 points) » : le sous-total est plafonné (vérifié sur l'outil officiel : 670 → 600).
  const additionalPoints = cap(canadianEducationBonus + frenchBonus + siblingBonus + provincialNomination, 600);

  const total = cap(coreHumanCapital + spouse.total + transferability.total + additionalPoints, CRS_TOTAL_MAX);

  return {
    age, education, firstLanguage, secondLanguage, canadianExperience,
    highWageExperience: labour.highWage, jobOfferPoints: labour.jobOffer, labourMarketIntegration: labour.total, labourMarketSource: labour.source,
    coreHumanCapital, coreHumanCapitalMax,
    spouseEducation: spouse.education, spouseLanguage: spouse.language, spouseExperience: spouse.experience, spouseFactors: spouse.total,
    transferabilityEducationLanguage: transferability.educationLanguage,
    transferabilityEducationExperience: transferability.educationExperience,
    transferabilityForeignExperienceLanguage: transferability.foreignExperienceLanguage,
    transferabilityForeignExperienceCanadianExperience: transferability.foreignExperienceCanadianExperience,
    transferabilityCertificate: transferability.certificate,
    transferabilityEducation: transferability.education,
    transferabilityForeignExperience: transferability.foreignExperience,
    skillTransferability: transferability.total,
    canadianEducationBonus, frenchBonus, siblingBonus, provincialNomination, additionalPoints,
    total,
  };
}

/** Maxima officiels depuis le 3 novembre 2026 : 570 (sans conjoint) ou 530 (avec) pour le capital humain, 1 270 au total. */
export const CRS_CORE_MAX_WITHOUT_SPOUSE = 570;
export const CRS_CORE_MAX_WITH_SPOUSE = 530;
export const CRS_TOTAL_MAX = 1270;

/**
 * Version du barème : UNE SEULE constante, lue par la calculatrice, le PDF, le message WhatsApp et les avis affichés.
 * À modifier ici uniquement, après relecture de la page officielle d'IRCC (jamais une date recopiée à la main ailleurs).
 */
export const CRS_GRID_VERSION = {
  /** Date d'entrée en vigueur de la grille (ISO). */
  effectiveFrom: "2026-11-03",
  /** Libellé affichable, en français. */
  effectiveFromLabel: "3 novembre 2026",
  /** Date de la dernière relecture sur canada.ca (ISO) : la même que CRS_SOURCE.verifiedAt. */
  verifiedAt: "2026-12-03",
  verifiedAtLabel: "3 décembre 2026",
  /** Phrase unique affichée sous le résultat. */
  statement: "Barème IRCC en vigueur depuis le 3 novembre 2026, vérifié le 3 décembre 2026",
  indicativeNotice: "Estimation indicative : seul le système Entrée express d'IRCC fait foi.",
} as const;

export const CRS_SOURCE = {
  organization: "Immigration, Réfugiés et Citoyenneté Canada (IRCC)",
  url: "https://www.canada.ca/fr/immigration-refugies-citoyennete/services/immigrer-canada/entree-express/verifier-note/criteries-scg.html",
  verifiedAt: CRS_GRID_VERSION.verifiedAt,
  note: "Grille en vigueur depuis le 3 novembre 2026 : note sur 1 270, facteur d'intégration au marché du travail (expérience canadienne ou offre d'emploi à salaire élevé, jamais les deux), aucune EIMT exigée pour l'offre d'emploi.",
} as const;
