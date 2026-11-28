/**
 * Vocabulaire du dossier selon la procédure (pays + type de visa).
 *
 * Les statuts internes (« soumis aux agences », « recrutement en cours », « contrat obtenu »…) viennent du circuit travail. Pour un dossier
 * d'études, de visite, de regroupement familial, de résidence ou d'e-Visa, parler d'employeur, d'agences partenaires ou de contrat n'a
 * aucun sens : ici, chaque procédure dispose de SES mots, pour l'administration comme pour le candidat. Les fonctions propres au
 * placement (employeurs, partenaires, offres, consentement de placement) ne concernent que la procédure travail.
 */

import { resolveProcedureKind, type ProcedureKind } from "./procedureKind";

export const kindOfProcedure = (procedureLabel?: string | null): ProcedureKind => resolveProcedureKind(procedureLabel);

/** Les outils de placement (employeurs, agences partenaires, offres, CVthèque, consentement) ne concernent que la procédure travail. */
export const isWorkProcedure = (procedureLabel?: string | null): boolean => resolveProcedureKind(procedureLabel) === "travail";

type Bilingual = { fr: string; en: string };

/** Statuts du circuit travail dont le sens change selon la procédure. Absent : le libellé général s'applique (il est neutre). */
const STATUS_BY_KIND: Partial<Record<ProcedureKind, Record<string, Bilingual>>> = {
  etudes: {
    soumis_agences: { fr: "Candidatures transmises", en: "Applications sent" },
    en_cours_recrutement: { fr: "Candidatures en cours d'examen", en: "Applications under review" },
    contrat_obtenu: { fr: "Admission obtenue", en: "Admission obtained" },
    visa_approuve: { fr: "Visa d'études approuvé", en: "Study visa approved" },
    recherche_employeur: { fr: "Choix des établissements", en: "Choosing institutions" },
    validation_adem: { fr: "Validation de l'admission", en: "Admission validation" },
    soumis: { fr: "Candidatures transmises", en: "Applications sent" },
  },
  visiteur: {
    soumis_agences: { fr: "Demande déposée", en: "Application filed" },
    en_cours_recrutement: { fr: "Demande en cours d'examen", en: "Application under review" },
    contrat_obtenu: { fr: "Réponse favorable reçue", en: "Favourable reply received" },
    visa_approuve: { fr: "Visa approuvé", en: "Visa approved" },
    recherche_employeur: { fr: "Préparation de la demande", en: "Preparing the application" },
    validation_adem: { fr: "Contrôle du dossier", en: "File check" },
    soumis: { fr: "Demande déposée", en: "Application filed" },
  },
  famille: {
    soumis_agences: { fr: "Dossier de regroupement déposé", en: "Family file filed" },
    en_cours_recrutement: { fr: "Dossier en cours d'examen", en: "File under review" },
    contrat_obtenu: { fr: "Décision favorable reçue", en: "Favourable decision received" },
    visa_approuve: { fr: "Visa approuvé", en: "Visa approved" },
    recherche_employeur: { fr: "Préparation du dossier familial", en: "Preparing the family file" },
    validation_adem: { fr: "Contrôle du dossier", en: "File check" },
    soumis: { fr: "Dossier de regroupement déposé", en: "Family file filed" },
  },
  residence: {
    soumis_agences: { fr: "Profil ou demande transmis", en: "Profile or application sent" },
    en_cours_recrutement: { fr: "Demande en cours d'examen", en: "Application under review" },
    contrat_obtenu: { fr: "Invitation ou nomination obtenue", en: "Invitation or nomination obtained" },
    visa_approuve: { fr: "Résidence approuvée", en: "Residence approved" },
    recherche_employeur: { fr: "Préparation du profil de sélection", en: "Preparing the selection profile" },
    validation_adem: { fr: "Contrôle du dossier", en: "File check" },
    soumis: { fr: "Profil ou demande transmis", en: "Profile or application sent" },
  },
  evisa: {
    soumis_agences: { fr: "Demande en ligne déposée", en: "Online application filed" },
    en_cours_recrutement: { fr: "Demande en cours d'examen", en: "Application under review" },
    contrat_obtenu: { fr: "Autorisation reçue", en: "Authorisation received" },
    visa_approuve: { fr: "e-Visa approuvé", en: "e-Visa approved" },
    recherche_employeur: { fr: "Préparation de la demande en ligne", en: "Preparing the online application" },
    validation_adem: { fr: "Contrôle de la demande", en: "Application check" },
    soumis: { fr: "Demande en ligne déposée", en: "Online application filed" },
  },
};

/** Libellé d'un statut pour CETTE procédure, ou null s'il n'y a pas de variante (le libellé général s'applique). */
export function procedureStatusVariant(status: string | null | undefined, procedureLabel: string | null | undefined, language: "fr" | "en" = "fr"): string | null {
  return STATUS_BY_KIND[resolveProcedureKind(procedureLabel)]?.[String(status ?? "").trim()]?.[language] ?? null;
}

/** Message du candidat à chaque statut, propre à sa procédure (jamais « contrat », « employeur » ou « partenaires » hors travail). */
const CLIENT_MESSAGE_BY_KIND: Partial<Record<ProcedureKind, Record<string, string>>> = {
  etudes: {
    soumis_agences: "Vos candidatures d'admission ont été transmises : nous attendons la réponse des établissements.",
    en_cours_recrutement: "Vos candidatures sont en cours d'examen par les établissements.",
    contrat_obtenu: "Bonne nouvelle : une admission a été obtenue pour vous. Nous préparons la suite (demande de visa d'études).",
  },
  visiteur: {
    soumis_agences: "Votre demande a été déposée : nous attendons la décision de l'autorité.",
    en_cours_recrutement: "Votre demande est en cours d'examen par l'autorité compétente.",
    contrat_obtenu: "Une réponse favorable a été reçue pour votre demande. Votre conseiller vous explique la suite.",
  },
  famille: {
    soumis_agences: "Votre dossier de regroupement familial a été déposé : nous attendons la décision de l'autorité.",
    en_cours_recrutement: "Votre dossier est en cours d'examen par l'autorité compétente.",
    contrat_obtenu: "Une décision favorable a été reçue pour votre dossier. Votre conseiller vous explique la suite.",
  },
  residence: {
    soumis_agences: "Votre profil ou votre demande a été transmis : nous attendons l'invitation ou la décision de l'autorité.",
    en_cours_recrutement: "Votre demande est en cours d'examen par l'autorité compétente.",
    contrat_obtenu: "Une invitation ou une nomination a été obtenue pour vous. Nous préparons la demande de résidence.",
  },
  evisa: {
    soumis_agences: "Votre demande d'e-Visa a été déposée : nous attendons la réponse du portail officiel.",
    en_cours_recrutement: "Votre demande d'e-Visa est en cours d'examen.",
    contrat_obtenu: "Votre autorisation électronique a été reçue. Votre conseiller vous la transmet.",
  },
};

export function procedureClientMessage(status: string | null | undefined, procedureLabel: string | null | undefined): string | null {
  return CLIENT_MESSAGE_BY_KIND[resolveProcedureKind(procedureLabel)]?.[String(status ?? "").trim()] ?? null;
}

/** Nom de l'étape « soumission » et de l'étape « décision » dans la frise du candidat. */
export function procedureTimelineLabels(procedureLabel: string | null | undefined): { submission: string; decision: string } {
  switch (resolveProcedureKind(procedureLabel)) {
    case "etudes": return { submission: "Candidatures", decision: "Admission et décision" };
    case "visiteur": return { submission: "Dépôt de la demande", decision: "Décision de l'autorité" };
    case "famille": return { submission: "Dépôt du dossier", decision: "Décision de l'autorité" };
    case "residence": return { submission: "Profil et demande", decision: "Invitation et décision" };
    case "evisa": return { submission: "Demande en ligne", decision: "Réponse du portail" };
    default: return { submission: "Soumission", decision: "Décision finale" };
  }
}

// ── CV et photo type passeport : ce que chaque procédure en attend ─────────────────────────────────────────────────────────────────

export type CvExpectation = "required" | "recommended" | "optional";

/** Le CV est exigé pour le travail ; il aide pour une résidence (profil de sélection) et des études, et n'est pas demandé pour le reste. */
export const cvExpectationFor = (kind: ProcedureKind): CvExpectation =>
  kind === "travail" ? "required" : kind === "residence" || kind === "etudes" ? "recommended" : "optional";

/** La photo type passeport « pour les employeurs » n'a de sens que pour le travail. */
export const passportPhotoForEmployersApplies = (kind: ProcedureKind): boolean => kind === "travail";

/** Phrase d'aide sous l'en-tête d'un dossier : CV reçu ou non, selon ce que la procédure en attend. */
export function dossierCvNote(kind: ProcedureKind, cvName: string | null): string {
  if (cvName) {
    return kind === "travail"
      ? `CV préévaluation : ${cvName}. Après activation visa travail : photo type passeport obligatoire pour employeurs.`
      : `CV préévaluation : ${cvName}.`;
  }
  switch (cvExpectationFor(kind)) {
    case "required": return "Aucun CV rattaché à ce précompte — relancez le candidat avant le bilan. Après activation visa travail : photo type passeport obligatoire pour employeurs.";
    case "recommended": return kind === "residence"
      ? "Aucun CV rattaché : recommandé pour établir le profil de sélection (expérience, langues), mais non bloquant."
      : "Aucun CV rattaché : facultatif pour une demande d'études, utile pour la lettre de motivation. Non bloquant.";
    default: return "Aucun CV rattaché : non exigé pour cette procédure.";
  }
}

/** Libellé court du badge CV de l'en-tête, ou null quand rien n'est à signaler. */
export function cvBadgeLabel(kind: ProcedureKind): { text: string; alert: boolean } | null {
  switch (cvExpectationFor(kind)) {
    case "required": return { text: "CV non reçu", alert: true };
    case "recommended": return { text: "CV non joint (recommandé)", alert: false };
    default: return null;
  }
}
