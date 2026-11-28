/**
 * Réponses données à l'inscription (listes courtes du formulaire d'inscription) traduites dans le vocabulaire du formulaire d'évaluation,
 * pour ne jamais faire ressaisir ce que le candidat a déjà indiqué. Une réponse inconnue ou « Autre » ne remplit rien.
 */
import { normalizePublicEvaluationProject } from "./evaluationFormRequirements";

const fold = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function evaluationEducationFromRegistration(value: string | null | undefined): string {
  const text = fold(value);
  if (!text) return "";
  if (/doctorat|phd/.test(text)) return "doctorat";
  if (/master|ingenieur|mba/.test(text)) return "master";
  if (/licence|bachelor/.test(text)) return "licence";
  if (/bts|dut|professionnelle|bac ?\+ ?2/.test(text)) return "bac2";
  if (/bac/.test(text)) return "bac";
  return "";
}

export function evaluationEmploymentFromRegistration(value: string | null | undefined): string {
  const text = fold(value);
  if (!text) return "";
  if (/etudiant/.test(text)) return "etudiant";
  if (/sans emploi/.test(text)) return "sans_emploi";
  if (/independant|entrepreneur/.test(text)) return "independant";
  if (/salarie|employe/.test(text)) return "employe";
  return "";
}

export type RegistrationProfileLike = { phone?: string | null; nationality?: string | null; educationLevel?: string | null; employmentStatus?: string | null; visaType?: string | null };

/** Champs du formulaire d'évaluation que l'inscription permet déjà de remplir (uniquement ceux qui ont une valeur). */
export function evaluationPrefillFromRegistration(profile: RegistrationProfileLike | null | undefined) {
  const result: { phone?: string; nationality?: string; educationLevel?: string; employmentStatus?: string; projectType?: "travail" | "etudes" | "tourisme" } = {};
  if (!profile) return result;
  if (profile.phone?.trim()) result.phone = profile.phone.trim();
  if (profile.nationality?.trim()) result.nationality = profile.nationality.trim();
  const education = evaluationEducationFromRegistration(profile.educationLevel);
  if (education) result.educationLevel = education;
  const employment = evaluationEmploymentFromRegistration(profile.employmentStatus);
  if (employment) result.employmentStatus = employment;
  const project = normalizePublicEvaluationProject(profile.visaType);
  if (project === "travail" || project === "etudes" || project === "tourisme") result.projectType = project;
  return result;
}

/** Niveaux de langue du CV (échelle de l'extraction) vers les options du formulaire d'évaluation. */
export function evaluationLanguageLevelFromCv(value: string | null | undefined): string {
  const text = (value ?? "").trim();
  return text === "debutant" ? "a1_a2" : text;
}
