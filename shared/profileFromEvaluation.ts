/**
 * Profil : ce que le candidat a déjà dit à l'évaluation ne lui est pas redemandé.
 * Seuls les champs VIDES du profil sont complétés, à la lecture (rien n'est écrasé ni enregistré) : une valeur saisie dans le profil prime toujours.
 */
export type ProfileGaps = {
  phone: string | null;
  nationality: string | null;
  dateOfBirth: string | null;
  educationLevel: string | null;
  employmentStatus: string | null;
  languageLevel: string | null;
};

export type EvaluationAnswers = {
  phone?: string | null;
  nationality?: string | null;
  dateOfBirth?: string | null;
  educationLevel?: string | null;
  employmentStatus?: string | null;
  frenchLevel?: string | null;
  englishLevel?: string | null;
} | null | undefined;

const clean = (value: unknown): string | null => {
  const text = typeof value === "string" ? value.trim() : "";
  return text ? text : null;
};

/** « Français : B2 · Anglais : A2 » : les niveaux déclarés à l'évaluation, quand le profil n'en a aucun. */
export function languageSummary(evaluation: EvaluationAnswers): string | null {
  const french = clean(evaluation?.frenchLevel);
  const english = clean(evaluation?.englishLevel);
  const parts = [french ? `Français : ${french}` : null, english ? `Anglais : ${english}` : null].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function fillProfileGaps<T extends ProfileGaps>(profile: T, evaluation: EvaluationAnswers): T & { prefilledFromEvaluation: string[] } {
  const prefilled: string[] = [];
  const pick = <K extends keyof ProfileGaps>(key: K, value: string | null): string | null => {
    const current = clean(profile[key]);
    if (current) return current;
    if (value) { prefilled.push(key); return value; }
    return profile[key] ?? null;
  };
  const next = {
    ...profile,
    phone: pick("phone", clean(evaluation?.phone)),
    nationality: pick("nationality", clean(evaluation?.nationality)),
    dateOfBirth: pick("dateOfBirth", clean(evaluation?.dateOfBirth)),
    educationLevel: pick("educationLevel", clean(evaluation?.educationLevel)),
    employmentStatus: pick("employmentStatus", clean(evaluation?.employmentStatus)),
    languageLevel: pick("languageLevel", languageSummary(evaluation)),
  };
  return { ...next, prefilledFromEvaluation: prefilled };
}
