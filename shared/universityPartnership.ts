/**
 * Corridor d'admission « Universités partenaires » : règles communes au serveur et à l'interface.
 *
 * Deux publics sur une même page publique (/universites-partenaires) :
 *  - les candidats découvrent les établissements partenaires PUBLIÉS par l'administration et déposent une demande
 *    d'admission (avec ou sans compte) ; 3M vérifie les pièces puis dépose auprès de l'établissement ;
 *  - les établissements (universités publiques ou privées, écoles) demandent un partenariat ; 3M vérifie
 *    l'établissement avant toute mise en avant.
 *
 * Règles de fond (à ne pas contourner) :
 *  - une demande de partenariat ne fait jamais d'un établissement un « partenaire » affiché : seul un établissement du
 *    catalogue études, publié (accréditation renseignée, relu) ET marqué « partenaire » par l'administration apparaît
 *    dans la vitrine ; aucun nom, logo, chiffre ou témoignage n'est inventé ;
 *  - l'admission est décidée par l'établissement, le visa par les autorités : 3M accompagne, vérifie et transmet.
 *
 * Distinct du portail recruteurs (placementPortal : employeurs et agences de placement, accès CVthèque) et du programme
 * d'apporteurs d'affaires (partnershipProgram : agences de voyage et particuliers rémunérés à la commission).
 */

export const UNIVERSITY_PARTNERS_PATH = "/universites-partenaires";
export const UNIVERSITY_PARTNERSHIP_FORM_ANCHOR = "demande-partenariat";

export const UNIVERSITY_REQUEST_STATUSES = ["submitted", "in_review", "agreement_in_progress", "active", "declined"] as const;
export type UniversityRequestStatus = (typeof UNIVERSITY_REQUEST_STATUSES)[number];

export const UNIVERSITY_REQUEST_STATUS_LABELS: Record<UniversityRequestStatus, { fr: string; en: string }> = {
  submitted: { fr: "Demande reçue", en: "Request received" },
  in_review: { fr: "Établissement en vérification", en: "Institution under verification" },
  agreement_in_progress: { fr: "Convention en préparation", en: "Agreement in preparation" },
  active: { fr: "Partenaire actif", en: "Active partner" },
  declined: { fr: "Demande non retenue", en: "Request declined" },
};

/** Demandes qui attendent une action de l'équipe. */
export const UNIVERSITY_REQUEST_OPEN_STATUSES: readonly UniversityRequestStatus[] = ["submitted", "in_review", "agreement_in_progress"];

export const UNIVERSITY_INSTITUTION_KINDS = ["university", "college", "business_school", "language_school", "vocational", "other"] as const;
export type UniversityInstitutionKind = (typeof UNIVERSITY_INSTITUTION_KINDS)[number];

export const UNIVERSITY_INSTITUTION_KIND_LABELS: Record<UniversityInstitutionKind, { fr: string; en: string }> = {
  university: { fr: "Université", en: "University" },
  college: { fr: "Collège / institut", en: "College / institute" },
  business_school: { fr: "École de commerce", en: "Business school" },
  language_school: { fr: "École de langues", en: "Language school" },
  vocational: { fr: "Formation professionnelle", en: "Vocational training" },
  other: { fr: "Autre établissement", en: "Other institution" },
};

/** Ce que l'établissement attend de la collaboration (cases à cocher, au moins une). */
export const UNIVERSITY_INTERESTS = ["visibility", "verified_applications", "agent_agreement", "info_sessions"] as const;
export type UniversityInterest = (typeof UNIVERSITY_INTERESTS)[number];

export const UNIVERSITY_INTEREST_LABELS: Record<UniversityInterest, { fr: string; en: string }> = {
  visibility: { fr: "Présenter nos programmes aux candidats d'Afrique centrale", en: "Present our programmes to candidates in Central Africa" },
  verified_applications: { fr: "Recevoir des candidatures dont les pièces ont été vérifiées", en: "Receive applications with verified documents" },
  agent_agreement: { fr: "Signer une convention de représentation (agent de recrutement)", en: "Sign a representation (recruitment agent) agreement" },
  info_sessions: { fr: "Organiser des séances d'information avec 3M", en: "Run information sessions with 3M" },
};

export const UNIVERSITY_FIELD_LIMITS = {
  institutionName: 255,
  city: 120,
  website: 300,
  contactName: 160,
  contactRole: 160,
  email: 320,
  phone: 50,
  programs: 1500,
  intakes: 300,
  message: 2000,
  adminNote: 2000,
} as const;

export const UNIVERSITY_PRIVACY_CONSENT_TEXT = {
  fr: "J'accepte que 3M TRAVEL AGENCY utilise ces informations pour étudier notre demande et nous recontacter.",
  en: "I agree that 3M TRAVEL AGENCY uses this information to review our request and contact us.",
} as const;

export const UNIVERSITY_DISPLAY_CONSENT_TEXT = {
  fr: "Une fois la collaboration validée par écrit, nous autorisons 3M à présenter le nom de notre établissement et nos programmes aux candidats.",
  en: "Once the collaboration is confirmed in writing, we allow 3M to present our institution's name and programmes to candidates.",
} as const;

export type UniversityRequestInput = {
  institutionName: string;
  countryCode: string;
  city?: string | null;
  website?: string | null;
  institutionKind: UniversityInstitutionKind;
  publicPrivate?: "public" | "private" | null;
  contactName: string;
  contactRole?: string | null;
  email: string;
  phone?: string | null;
  programs?: string | null;
  intakes?: string | null;
  interests: UniversityInterest[];
  message?: string | null;
  privacyConsent: boolean;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Premier problème bloquant d'une demande, ou null. Messages en français (le formulaire bilingue les affiche tels quels). */
export function universityRequestProblem(input: UniversityRequestInput): string | null {
  if (input.institutionName.trim().length < 3) return "Indiquez le nom officiel de l'établissement / Enter the institution's official name.";
  if (!/^[A-Z]{2}$/.test(input.countryCode.trim().toUpperCase())) return "Choisissez le pays de l'établissement / Choose the institution's country.";
  if (input.contactName.trim().length < 2) return "Indiquez le nom de la personne à contacter / Enter the contact person's name.";
  if (!EMAIL_RE.test(input.email.trim())) return "Adresse e-mail invalide / Invalid email address.";
  if (!input.interests.length) return "Cochez au moins un type de collaboration / Tick at least one type of collaboration.";
  if (!input.privacyConsent) return "Votre accord est nécessaire pour envoyer la demande / Your consent is required to send the request.";
  return null;
}

/** Référence lisible d'une demande : UNI-2026-0007. */
export function universityRequestReference(id: number, createdAt: Date | string | null | undefined): string {
  const year = createdAt ? new Date(createdAt).getUTCFullYear() : new Date().getUTCFullYear();
  return `UNI-${Number.isFinite(year) ? year : new Date().getUTCFullYear()}-${String(Math.max(0, Math.trunc(id))).padStart(4, "0")}`;
}

/** Adresse d'établissement nettoyée : ajoute https:// si absent, refuse tout autre protocole. */
export function normalizeInstitutionWebsite(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withProtocol);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString().slice(0, UNIVERSITY_FIELD_LIMITS.website);
  } catch {
    return null;
  }
}

/**
 * Un établissement apparaît dans la vitrine publique seulement s'il est publié dans le catalogue études ET marqué
 * partenaire par l'administration. Une demande de partenariat seule n'y suffit jamais.
 */
export function isShowcasedPartnerInstitution(institution: { status: string; agencyRelation: string }): boolean {
  return institution.status === "published" && institution.agencyRelation === "partner";
}

/**
 * Lien catalogue ↔ demande : passer la demande en « partenaire actif » marque l'établissement relié comme partenaire,
 * mais seulement si l'établissement a autorisé sa présentation. Quitter « actif » le ramène à « référencé ».
 */
export function agencyRelationForRequestStatus(status: UniversityRequestStatus, displayConsent: boolean): "partner" | "listed" {
  return status === "active" && displayConsent ? "partner" : "listed";
}

// ─── Demande d'admission sans compte ──────────────────────────────────────────────────────────────

/** Une demande d'admission sans compte ouvre une fiche candidat (évaluation) rattachée par acquisitionCampaign = « admission:<id de rentrée> ». */
export const ADMISSION_CAMPAIGN_PREFIX = "admission:";
export const admissionCampaign = (intakeId: number) => `${ADMISSION_CAMPAIGN_PREFIX}${Math.trunc(intakeId)}`;
export function intakeIdFromAdmissionCampaign(campaign: string | null | undefined): number | null {
  const match = /^admission:(\d+)$/.exec(String(campaign ?? ""));
  return match ? Number(match[1]) : null;
}

export const ADMISSION_REQUEST_CONSENT_VERSION = "2026-12";
export const ADMISSION_REQUEST_CONSENT_TEXT =
  "J'autorise 3M TRAVEL AGENCY à étudier mon profil pour cette demande d'admission, à me recontacter et, avec mon accord, à préparer ma candidature auprès de l'établissement. Aucune admission n'est garantie : la décision appartient à l'établissement.";

export const STUDY_EDUCATION_LEVELS = ["Baccalauréat / fin du secondaire", "BTS / DUT / Bac+2", "Licence / Bachelor (Bac+3)", "Master (Bac+5)", "Doctorat", "Autre"] as const;
/** Libellés anglais des niveaux : la valeur enregistrée reste la valeur française (même lecture côté équipe). */
export const STUDY_EDUCATION_LEVEL_LABELS_EN: Record<(typeof STUDY_EDUCATION_LEVELS)[number], string> = {
  "Baccalauréat / fin du secondaire": "Secondary school leaving certificate",
  "BTS / DUT / Bac+2": "Two-year higher diploma (BTS / DUT)",
  "Licence / Bachelor (Bac+3)": "Bachelor's degree (3 years)",
  "Master (Bac+5)": "Master's degree (5 years)",
  "Doctorat": "PhD",
  "Autre": "Other",
};
export const ADMISSION_REQUEST_CONSENT_TEXT_EN =
  "I authorise 3M TRAVEL AGENCY to review my profile for this admission request, to contact me and, with my agreement, to prepare my application to the institution. No admission is guaranteed: the decision belongs to the institution.";

/**
 * Pièces généralement demandées pour une admission (repère général, affiché sur la page publique).
 * La liste exacte dépend de l'établissement et du programme : le conseiller la confirme pour chaque demande.
 */
export const ADMISSION_TYPICAL_DOCUMENTS: ReadonlyArray<{ fr: string; en: string }> = [
  { fr: "Passeport en cours de validité", en: "Valid passport" },
  { fr: "Diplômes et relevés de notes des dernières années", en: "Diplomas and recent academic transcripts" },
  { fr: "CV à jour", en: "Up-to-date CV" },
  { fr: "Lettre de motivation pour le programme choisi", en: "Statement of purpose for the chosen programme" },
  { fr: "Test de langue si l'établissement l'exige (TCF, DELF, IELTS, TOEFL…)", en: "Language test if required (TCF, DELF, IELTS, TOEFL…)" },
  { fr: "Traductions des pièces qui ne sont ni en français ni en anglais", en: "Translations of documents not in French or English" },
];

/** Étapes du corridor côté candidat : la vérification par 3M précède toujours le dépôt auprès de l'établissement. */
export const ADMISSION_CORRIDOR_STEPS: ReadonlyArray<{ fr: string; en: string }> = [
  { fr: "Vous choisissez un établissement, un programme et une rentrée", en: "You choose an institution, a programme and an intake" },
  { fr: "Un conseiller 3M vous recontacte et vérifie vos pièces (authenticité, lisibilité, traductions)", en: "A 3M advisor contacts you and checks your documents (authenticity, legibility, translations)" },
  { fr: "3M dépose le dossier complet auprès de l'établissement et suit sa réponse", en: "3M submits the complete file to the institution and follows up on its answer" },
  { fr: "Vous suivez chaque étape dans votre espace, jusqu'au visa études", en: "You follow every step in your space, up to the study visa" },
];

/** Adresses de la page « Universités partenaires » : française (candidats) et anglaise (établissements du monde entier). */
export const UNIVERSITY_PAGE_PATHS = { fr: "/universites-partenaires", en: "/en/partner-universities" } as const;

/** Titre et description de la page, partagés par la page elle-même et le rendu serveur (moteurs de recherche, aperçus). */
export const UNIVERSITY_PAGE_SEO = {
  fr: {
    title: "Universités partenaires et admission | 3M TRAVEL AGENCY",
    description: "Admission accompagnée dans une université partenaire : pièces vérifiées par 3M, dossier déposé, suivi jusqu'au visa. Universités : devenez partenaire.",
  },
  en: {
    title: "University partners: recruit in Central Africa | 3M TRAVEL AGENCY",
    description: "Universities worldwide: receive complete, document-checked applications from non-EU candidates in Cameroon and Central Africa. Become a 3M partner.",
  },
} as const;
