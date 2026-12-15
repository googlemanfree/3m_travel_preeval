/** Clé sessionStorage : coordonnées saisies dans l’évaluation gratuite, reprises par l’inscription. */
export const REGISTER_PREFILL_KEY = "3m_register_prefill_v1";

export type RegisterPrefill = { fullName?: string; email?: string; phone?: string; nationality?: string; destination?: string; dossierCode?: string | null; projectType?: string };

/** Projet choisi dans l'évaluation (travail / etudes / tourisme) → libellé du champ « Type de projet » de l'inscription. */
export function registrationProjectTypeFromEvaluation(projectType: string | null | undefined): string {
  switch (String(projectType ?? "").trim().toLowerCase()) {
    case "travail": return "Travail";
    case "etudes": return "Études";
    case "tourisme": return "Tourisme / visite";
    default: return "";
  }
}

export function readRegisterPrefill(): RegisterPrefill {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(REGISTER_PREFILL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as RegisterPrefill;
    return {
      fullName: typeof parsed.fullName === "string" ? parsed.fullName.slice(0, 200) : undefined,
      email: typeof parsed.email === "string" ? parsed.email.slice(0, 320) : undefined,
      phone: typeof parsed.phone === "string" ? parsed.phone.slice(0, 40) : undefined,
      nationality: typeof parsed.nationality === "string" ? parsed.nationality.slice(0, 100) : undefined,
      destination: typeof parsed.destination === "string" ? parsed.destination.slice(0, 120) : undefined,
      dossierCode: typeof parsed.dossierCode === "string" ? parsed.dossierCode.slice(0, 40) : null,
      projectType: typeof parsed.projectType === "string" ? parsed.projectType.slice(0, 40) : undefined,
    };
  } catch {
    return {};
  }
}
