/**
 * Mise en relation automatique : besoin de recrutement ↔ fiches publiées de la CVthèque.
 *
 * Le score est une aide au tri pour 3M, jamais une décision : il ne lit que des informations professionnelles déjà
 * visibles sur la carte anonymisée (métier, compétences, expérience, langues, destinations, disponibilité). Jamais de
 * nom, nationalité, âge, photo ni coordonnée. Le diplôme n'entre pas dans le score (il n'est jamais obligatoire).
 */

import type { Availability } from "./cvtheque";

export type MatchNeed = {
  title: string;
  country: string;
  requiredSkills?: string | null;
  requiredQualifications?: string | null;
  requiredExperience?: string | null;
  requiredLanguages?: string | null;
  foreignApplications?: string | null;
  noLocalWorkAuth?: string | null;
};

export type MatchProfile = {
  jobTitle: string | null;
  sector?: string | null;
  skills: string[];
  languages: string[];
  destinations: string[];
  experienceYears: number | null;
  availability: string | null;
  residenceCountry?: string | null;
};

export type MatchCriterion = "poste" | "competences" | "experience" | "langues" | "destination" | "disponibilite";

export type MatchResult = {
  /** 0 à 100, rapporté aux seuls critères que le besoin renseigne. */
  score: number;
  /** Le métier ou au moins une compétence correspond : sans cela, la fiche n'est jamais suggérée. */
  relevant: boolean;
  reasons: string[];
  warnings: string[];
};

/** Poids des critères. Un critère que le besoin ne renseigne pas est retiré du calcul (pas de pénalité). */
export const MATCH_WEIGHTS: Record<MatchCriterion, number> = {
  poste: 40,
  competences: 30,
  experience: 12,
  langues: 8,
  destination: 5,
  disponibilite: 5,
};

/** En dessous de ce score, une fiche n'est pas suggérée. */
export const MATCH_MIN_SCORE = 35;
export const MATCH_MAX_SUGGESTIONS = 10;
/** Nombre maximal de fiches publiées examinées pour un besoin (les plus récentes d'abord). */
export const MATCH_POOL_LIMIT = 1000;

const AVAILABILITY_POINTS: Record<Availability, number> = { immediate: 1, one_month: 0.8, three_months: 0.4, later: 0 };
const AVAILABILITY_REASON: Record<Availability, string> = {
  immediate: "Disponible immédiatement",
  one_month: "Disponible sous un mois",
  three_months: "Disponible sous trois mois",
  later: "Disponible plus tard",
};

const STOPWORDS = new Set([
  "les", "des", "une", "pour", "avec", "dans", "sur", "par", "aux", "est", "son", "ses", "leur", "plus", "tres", "bon", "bonne",
  "and", "the", "for", "with", "h/f", "f/h", "hf", "fh", "poste", "agent", "agente", "travail", "metier", "niveau", "experience",
  "ans", "annee", "annees", "minimum", "min", "requis", "requise", "souhaite", "souhaitee", "connaissance", "connaissances",
]);

const normalize = (value: string) => value.toLocaleLowerCase("fr").normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Mots significatifs d'un texte, sans accents ni mots vides. */
export function matchTokens(value: string | null | undefined): string[] {
  const seen = new Set<string>();
  for (const raw of normalize(String(value ?? "")).split(/[^a-z0-9+#]+/)) {
    if (raw.length >= 3 && !STOPWORDS.has(raw) && !/^\d+$/.test(raw)) seen.add(raw);
  }
  return Array.from(seen);
}

/** Deux mots correspondent s'ils sont égaux ou partagent une longue racine commune (soudeur / soudeuse, infirmier / infirmière). */
export function tokensMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const shortest = Math.min(a.length, b.length);
  if (shortest < 5) return false;
  let common = 0;
  while (common < shortest && a[common] === b[common]) common += 1;
  return common >= Math.max(5, shortest - 2);
}

const anyMatch = (tokens: string[], pool: string[]) => tokens.some((token) => pool.some((other) => tokensMatch(token, other)));

/** Éléments d'une liste saisie librement par l'employeur (virgule, point-virgule, retour à la ligne, « et »). */
export function needItems(value: string | null | undefined): string[] {
  return String(value ?? "")
    .split(/[,;\n/•·]|\bet\b|\band\b/i)
    .map((item) => item.replace(/\s+/g, " ").trim())
    .filter((item) => matchTokens(item).length > 0)
    .slice(0, 15);
}

/** Premier nombre d'années demandé (« 3 ans », « minimum 2 années », « 5+ »). */
export function requiredYears(value: string | null | undefined): number | null {
  const match = String(value ?? "").match(/(\d{1,2})/);
  if (!match) return null;
  const years = Number(match[1]);
  return years > 0 && years <= 40 ? years : null;
}

export function scoreProfileForNeed(need: MatchNeed, profile: MatchProfile): MatchResult {
  const reasons: string[] = [];
  const warnings: string[] = [];
  let earned = 0;
  let possible = 0;

  const titleTokens = matchTokens(need.title);
  const jobTokens = matchTokens(profile.jobTitle);
  const sectorTokens = matchTokens(profile.sector);
  const skillTokens = profile.skills.flatMap((skill) => matchTokens(skill));

  // Métier : part des mots de l'intitulé retrouvés dans le métier déclaré (le secteur ne compte qu'à moitié).
  let titleHit = false;
  if (titleTokens.length) {
    possible += MATCH_WEIGHTS.poste;
    const inJob = titleTokens.filter((token) => anyMatch([token], jobTokens)).length;
    const inSector = titleTokens.filter((token) => !anyMatch([token], jobTokens) && anyMatch([token], [...sectorTokens, ...skillTokens])).length;
    const ratio = Math.min(1, (inJob + inSector * 0.5) / titleTokens.length);
    earned += MATCH_WEIGHTS.poste * ratio;
    titleHit = inJob > 0;
    if (inJob > 0) reasons.push(`Métier proche du poste : ${profile.jobTitle}`);
    else if (inSector > 0) reasons.push("Poste lié au secteur ou aux compétences du profil");
  }

  // Compétences et qualifications demandées, retrouvées dans les compétences ou le métier du profil.
  const required = [...needItems(need.requiredSkills), ...needItems(need.requiredQualifications)];
  let skillHit = false;
  if (required.length) {
    possible += MATCH_WEIGHTS.competences;
    const pool = [...skillTokens, ...jobTokens];
    const matched = required.filter((item) => anyMatch(matchTokens(item), pool));
    earned += MATCH_WEIGHTS.competences * (matched.length / required.length);
    skillHit = matched.length > 0;
    if (matched.length) reasons.push(`Compétences : ${matched.length} sur ${required.length} (${matched.slice(0, 4).join(", ")})`);
  }

  const years = requiredYears(need.requiredExperience);
  if (years) {
    possible += MATCH_WEIGHTS.experience;
    if (profile.experienceYears === null || profile.experienceYears === undefined) {
      warnings.push("Expérience non renseignée sur la fiche");
    } else {
      earned += MATCH_WEIGHTS.experience * Math.min(1, profile.experienceYears / years);
      if (profile.experienceYears >= years) reasons.push(`Expérience : ${profile.experienceYears} an(s) pour ${years} demandé(s)`);
      else warnings.push(`Expérience : ${profile.experienceYears} an(s) pour ${years} demandé(s)`);
    }
  }

  const languages = needItems(need.requiredLanguages);
  if (languages.length) {
    possible += MATCH_WEIGHTS.langues;
    const pool = profile.languages.flatMap((language) => matchTokens(language));
    const matched = languages.filter((language) => anyMatch(matchTokens(language), pool));
    earned += MATCH_WEIGHTS.langues * (matched.length / languages.length);
    if (matched.length) reasons.push(`Langues : ${matched.join(", ")}`);
    if (matched.length < languages.length) warnings.push(`Langue(s) à vérifier : ${languages.filter((language) => !matched.includes(language)).join(", ")}`);
  }

  const countryTokens = matchTokens(need.country);
  if (countryTokens.length) {
    possible += MATCH_WEIGHTS.destination;
    const destinationTokens = profile.destinations.flatMap((destination) => matchTokens(destination));
    if (anyMatch(countryTokens, destinationTokens)) {
      earned += MATCH_WEIGHTS.destination;
      reasons.push(`Destination souhaitée : ${need.country}`);
    } else if (profile.destinations.length === 0) {
      earned += MATCH_WEIGHTS.destination / 2;
    }
  }

  possible += MATCH_WEIGHTS.disponibilite;
  const availability = profile.availability as Availability | null;
  if (availability && availability in AVAILABILITY_POINTS) {
    earned += MATCH_WEIGHTS.disponibilite * AVAILABILITY_POINTS[availability];
    if (availability !== "later") reasons.push(AVAILABILITY_REASON[availability]);
  }

  // Déclarations de l'employeur : de simples points de vigilance, jamais un motif d'exclusion automatique.
  if (need.noLocalWorkAuth === "no") warnings.push("L’employeur déclare ne pas accepter les candidats sans autorisation de travail locale : à vérifier");
  if (need.foreignApplications === "no" && profile.residenceCountry && !anyMatch(countryTokens, matchTokens(profile.residenceCountry))) {
    warnings.push("L’employeur déclare ne pas accepter les candidatures de l’étranger : à vérifier");
  }

  const score = possible ? Math.round((earned / possible) * 100) : 0;
  return { score, relevant: titleHit || skillHit, reasons, warnings };
}

/** Classe les fiches pour un besoin : seules les fiches pertinentes au-dessus du seuil, meilleures d'abord. */
export function rankProfilesForNeed<T extends MatchProfile>(need: MatchNeed, profiles: T[], limit = MATCH_MAX_SUGGESTIONS): Array<{ profile: T; match: MatchResult }> {
  return profiles
    .map((profile) => ({ profile, match: scoreProfileForNeed(need, profile) }))
    .filter(({ match }) => match.relevant && match.score >= MATCH_MIN_SCORE)
    .sort((a, b) => b.match.score - a.match.score)
    .slice(0, limit);
}
