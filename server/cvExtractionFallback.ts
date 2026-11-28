/**
 * Lecture de secours d'un CV, sans modèle d'IA : mots-clés écrits noir sur blanc (diplôme, années, langues, tests, ancienneté déclarée).
 * Sert quand l'analyse IA est indisponible ou ne renvoie rien, et corrige les variantes d'écriture de ses réponses
 * (« Licence », « C1 », « 5-10 ans »…) qui étaient jetées en silence. Rien n'est deviné : un champ absent du texte reste absent.
 */
import type { CVExtractedFields } from "./aiEvaluationService";

const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function canonicalEducationLevel(value: unknown): CVExtractedFields["educationLevel"] | undefined {
  const text = fold(String(value ?? "")).replace(/[^a-z0-9+ ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return undefined;
  if (/doctorat|phd|doctorate|\bdoctor\b/.test(text)) return "doctorat";
  if (/master|mba|ingenieur|engineer|bac ?\+ ?5|\bm[12]\b|\bmsc\b/.test(text)) return "master";
  if (/licence|bachelor|bac ?\+ ?[34]|\bl[123]\b|maitrise|\bbsc\b|\bba\b/.test(text)) return "licence";
  if (/bts|\bdut\b|deug|bac ?\+ ?2|\bhnd\b|\bdts\b|\bdeust\b/.test(text)) return "bac2";
  if (/^(bac|baccalaureat|a level|high school)/.test(text) || /baccalaureat|probatoire|\bgce\b|a level/.test(text)) return "bac";
  return undefined;
}

export function canonicalEmploymentStatus(value: unknown): CVExtractedFields["employmentStatus"] | undefined {
  const text = fold(String(value ?? ""));
  if (/etudiant|student|eleve/.test(text)) return "etudiant";
  if (/sans emploi|chomeur|recherche d.?emploi|job.?seek|unemployed/.test(text)) return "sans_emploi";
  if (/independant|freelance|auto.?entrepreneur|entrepreneur|self.?employed|gerant|fondateur/.test(text)) return "independant";
  if (/employe|salarie|employee|cadre|\bemploi\b/.test(text)) return "employe";
  return undefined;
}

export function canonicalExperience(value: unknown): CVExtractedFields["yearsOfExperience"] | undefined {
  const text = fold(String(value ?? "")).replace(/[–—]/g, "-");
  if (!text) return undefined;
  if (/^(0-1|1-3|3-5|5-10|10\+)$/.test(text)) return text as CVExtractedFields["yearsOfExperience"];
  const range = /(\d+)\s*(?:-|a|to)\s*(\d+)/.exec(text);
  const plus = /(?:plus de|\+|over|more than)\s*(\d+)|(\d+)\s*\+/.exec(text);
  const single = /(\d+)\s*(?:ans?|years?|annees?)/.exec(text) ?? /^(\d+)$/.exec(text);
  const years = range ? Number(range[1]) : plus ? Number(plus[1] ?? plus[2]) : single ? Number(single[1]) : null;
  if (years === null || !Number.isFinite(years)) return undefined;
  if (years >= 10) return "10+";
  if (years >= 5) return "5-10";
  if (years >= 3) return "3-5";
  if (years >= 1) return "1-3";
  return "0-1";
}

export function canonicalLanguageLevel(value: unknown): CVExtractedFields["frenchLevel"] | undefined {
  const text = fold(String(value ?? ""));
  if (!text) return undefined;
  if (/^(natif|c1_c2|b2|b1|debutant)$/.test(text)) return text as CVExtractedFields["frenchLevel"];
  if (/natif|native|maternelle|mother/.test(text)) return "natif";
  if (/\bc[12]\b|courant|bilingue|fluent|proficien|maitrise/.test(text)) return "c1_c2";
  if (/\bb2\b|avance|upper|advanced/.test(text)) return "b2";
  if (/\bb1\b|intermediaire|intermediate|moyen|bon|good/.test(text)) return "b1";
  if (/\ba[12]\b|debutant|beginner|basic|notions|scolaire|elementaire/.test(text)) return "debutant";
  return undefined;
}

const LEVEL_WORDS = "natif|native|langue maternelle|maternelle|bilingue|courant|fluent|avance|advanced|upper[- ]intermediate|intermediaire|intermediate|bon niveau|good|moyen|debutant|beginner|basic|notions|scolaire|elementaire|[abc][12]";

function languageLevel(lines: string[], names: RegExp): CVExtractedFields["frenchLevel"] | undefined {
  for (const line of lines) {
    if (!names.test(line)) continue;
    const after = line.split(names).slice(1).join(" ");
    const match = new RegExp(`\\b(${LEVEL_WORDS})\\b`, "i").exec(after) ?? new RegExp(`\\b(${LEVEL_WORDS})\\b`, "i").exec(line);
    if (match) return canonicalLanguageLevel(match[1]);
  }
  return undefined;
}

const DIPLOMA_LINE = /doctorat|phd|master|mba|ingenieur|licence|bachelor|maitrise|\bbts\b|\bdut\b|deug|baccalaureat|bac ?\+ ?[2-5]|\bhnd\b/i;
const RANK: Record<string, number> = { bac: 1, bac2: 2, licence: 3, master: 4, doctorat: 5 };

export function extractCVFieldsHeuristic(cvText: string): CVExtractedFields {
  const rawLines = cvText.replace(/\0/g, "").split(/\r?\n/).map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (rawLines.length === 0) return {};
  const lines = rawLines.map(fold);
  const result: CVExtractedFields = {};

  // Diplôme le plus élevé cité : niveau, intitulé, année et domaine lus sur la même ligne.
  let best: { level: NonNullable<CVExtractedFields["educationLevel"]>; index: number } | null = null;
  lines.forEach((line, index) => {
    if (!DIPLOMA_LINE.test(line)) return;
    const level = canonicalEducationLevel(line);
    if (level && (!best || RANK[level] > RANK[best.level])) best = { level, index };
  });
  if (best) {
    const { level, index } = best as { level: NonNullable<CVExtractedFields["educationLevel"]>; index: number };
    result.educationLevel = level;
    const original = rawLines[index];
    result.diplomaTitle = original.slice(0, 180);
    const years = Array.from(original.matchAll(/\b(19[89]\d|20[0-4]\d)\b/g)).map((m) => m[1]);
    if (years.length) result.graduationYear = years[years.length - 1];
    const field = /(?:licence|master|bachelor|bts|dut|ingenieur|doctorat|maitrise|mba)\s+(?:professionnel(?:le)?\s+|pro\s+)?(?:en|in|of|de|d['’])\s*([^,;.|(\n–-]{3,80})/i.exec(original);
    if (field) result.fieldOfStudy = field[1].replace(/\b(19|20)\d{2}\b.*$/, "").trim().slice(0, 160) || undefined;
    if (!result.fieldOfStudy) delete result.fieldOfStudy;
  }

  // Ancienneté : seulement quand le CV l'écrit (« 8 ans d'expérience »).
  const explicit = /(\d{1,2})\s*\+?\s*(?:ans?|years?|annees?)\s+(?:d['’ ]?\s*)?(?:experience|exp[eé]rience|of experience|in)/i.exec(fold(cvText));
  if (explicit) result.yearsOfExperience = canonicalExperience(`${explicit[1]} ans`);

  // Situation : mots écrits tels quels.
  const joined = lines.join(" \n ");
  if (/\bsans emploi\b|recherche d.?emploi|\bjob ?seeker\b|\bactuellement disponible\b/.test(joined)) result.employmentStatus = "sans_emploi";
  else if (/\b(freelance|auto.?entrepreneur|travailleur independant|fondateur|gerant|self.?employed)\b/.test(joined)) result.employmentStatus = "independant";
  else if (/\betudiant(?:e)?\b|\bstudent\b/.test(joined) && !/\b(experience professionnelle|work experience|parcours professionnel)\b/.test(joined)) result.employmentStatus = "etudiant";

  // Poste actuel : intitulé écrit après une étiquette explicite.
  const labelled = rawLines.find((line) => /^(poste actuel|current (?:position|job|role)|fonction actuelle|titre du poste|job title)\s*[:\-–]/i.test(line));
  if (labelled) {
    result.currentJobTitle = labelled.replace(/^[^:\-–]+[:\-–]\s*/, "").slice(0, 160);
    result.employmentStatus ??= "employe";
  }

  // Langues et tests.
  const french = languageLevel(lines, /\b(?:francais|french)\b/);
  const english = languageLevel(lines, /\b(?:anglais|english)\b/);
  if (french) result.frenchLevel = french;
  if (english) result.englishLevel = english;
  const tests = Array.from(new Set(Array.from(cvText.matchAll(/\b(TEF(?: Canada)?|TCF(?: Canada)?|DELF|DALF|IELTS|TOEFL|TOEIC|CELPIP|Goethe|Duolingo)\b/gi)).map((m) => m[1].toUpperCase())));
  if (tests.length) result.languageTestsTaken = tests.join(", ").slice(0, 160);
  return result;
}

/** Les champs de l'IA priment ; le texte lu en direct complète ceux qu'elle n'a pas trouvés. */
export function mergeCvFields(primary: CVExtractedFields, fallback: CVExtractedFields): CVExtractedFields {
  const merged: Record<string, unknown> = { ...fallback };
  for (const [key, value] of Object.entries(primary)) if (value !== undefined && value !== null && value !== "") merged[key] = value;
  return merged as CVExtractedFields;
}
