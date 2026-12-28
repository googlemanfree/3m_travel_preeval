import type { CountryProcedureComplete } from "./procedures107Complete";

/**
 * Comparateur de destinations : lecture des fiches et du profil déclaré.
 * Aucune note ni pourcentage : seules les informations des fiches et des points à préparer sont affichés.
 */
export type ComparisonProfile = {
  education: "" | "bac" | "bac_plus_2" | "bac_plus_3" | "master_phd";
  experience: "" | "0_1_ans" | "1_3_ans" | "3_5_ans" | "plus_5_ans";
  targetVisa: "tous" | "travail" | "etudes" | "visiteur";
};

export const DEFAULT_COMPARISON_PROFILE: ComparisonProfile = { education: "", experience: "", targetVisa: "tous" };

export const VISA_TYPE_LABELS: Record<CountryProcedureComplete["visaType"], string> = {
  travail: "Travail",
  etudes: "Études",
  visiteur: "Visite",
};

const EDUCATION = ["bac", "bac_plus_2", "bac_plus_3", "master_phd"];
const EXPERIENCE = ["0_1_ans", "1_3_ans", "3_5_ans", "plus_5_ans"];
const TARGETS = ["tous", "travail", "etudes", "visiteur"];

/** Profil enregistré sur l'appareil : toute valeur inconnue (ancienne version, stockage abîmé) reprend la valeur par défaut. */
export function readComparisonProfile(raw: string | null): ComparisonProfile {
  try {
    const saved = (JSON.parse(raw ?? "null") ?? {}) as Partial<Record<keyof ComparisonProfile, string>>;
    return {
      education: EDUCATION.includes(saved.education ?? "") ? (saved.education as ComparisonProfile["education"]) : DEFAULT_COMPARISON_PROFILE.education,
      experience: EXPERIENCE.includes(saved.experience ?? "") ? (saved.experience as ComparisonProfile["experience"]) : DEFAULT_COMPARISON_PROFILE.experience,
      targetVisa: TARGETS.includes(saved.targetVisa ?? "") ? (saved.targetVisa as ComparisonProfile["targetVisa"]) : DEFAULT_COMPARISON_PROFILE.targetVisa,
    };
  } catch {
    return DEFAULT_COMPARISON_PROFILE;
  }
}

export type ProfileNote = { tone: "ok" | "check"; text: string };

/** Points à préparer selon le profil déclaré. Ce sont des conseils de préparation, jamais une estimation des chances. */
export function profileNotes(profile: ComparisonProfile, country: Pick<CountryProcedureComplete, "visaType">): ProfileNote[] {
  const notes: ProfileNote[] = [];
  if (profile.targetVisa !== "tous") {
    notes.push(profile.targetVisa === country.visaType
      ? { tone: "ok", text: "Correspond au type de séjour que vous cherchez." }
      : { tone: "check", text: `Vous cherchez « ${VISA_TYPE_LABELS[profile.targetVisa]} », cette fiche concerne « ${VISA_TYPE_LABELS[country.visaType]} ».` });
  }
  if (country.visaType === "travail") {
    if (!profile.experience) notes.push({ tone: "ok", text: "Préparez CV, diplômes et certificats de travail." });
    else notes.push(profile.experience === "0_1_ans"
      ? { tone: "check", text: "Peu d’expérience déclarée : rassemblez attestations de stage et certificats de travail." }
      : { tone: "ok", text: "Expérience déclarée : préparez les certificats de travail qui la prouvent." });
    if (profile.education === "bac") notes.push({ tone: "check", text: "Vérifiez si le métier visé exige un diplôme ou une certification." });
  }
  if (country.visaType === "etudes") {
    if (!profile.education) notes.push({ tone: "ok", text: "Préparez diplômes et relevés de notes." });
    else notes.push(profile.education === "bac"
      ? { tone: "ok", text: "Avec un bac, cherchez les programmes de premier cycle." }
      : { tone: "ok", text: "Diplôme du supérieur déclaré : préparez vos relevés de notes de chaque année." });
  }
  if (country.visaType === "visiteur") notes.push({ tone: "check", text: "Préparez les preuves de votre retour : emploi, famille, études ou biens." });
  return notes;
}

/** Nombre de pièces listées dans la fiche (toutes rubriques). */
export const documentCount = (country: Pick<CountryProcedureComplete, "requiredDocuments">) =>
  country.requiredDocuments.reduce((total, group) => total + group.documents.length, 0);

export const MAX_COMPARED = 8;
export const SHARE_PARAM = "pays";

/** Identifiants reçus dans un lien partagé (?pays=canada-travail,france-etudes) : inconnus et doublons écartés. */
export function parseSharedIds(search: string, known: ReadonlySet<string>): string[] {
  const raw = new URLSearchParams(search).get(SHARE_PARAM) ?? "";
  return Array.from(new Set(raw.split(",").map((id) => id.trim()))).filter((id) => known.has(id)).slice(0, MAX_COMPARED);
}

/** Favoris enregistrés : liste de textes uniquement, sinon liste vide. */
export function readFavoriteIds(raw: string | null): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}
