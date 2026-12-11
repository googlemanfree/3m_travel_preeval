/**
 * Page « Preuves et confiance » (FR /preuves-et-confiance, EN /en/proof-and-trust) destinée aux partenaires internationaux
 * (employeurs, agences de placement, universités) et aux candidats.
 *
 * RÈGLE ABSOLUE : rien d'inventé. La page n'affiche que :
 *  - des faits vérifiables de l'entreprise (identité légale, bureaux) tirés de shared/legalIdentity.ts ;
 *  - des engagements de méthode (ce que 3M fait et ne fait jamais) ;
 *  - des résultats et références partenaires saisis par l'administration AVEC la preuve de l'accord écrit de la personne
 *    ou de l'organisation concernée, puis publiés par un administrateur (table trust_proof_items) ;
 *  - les avis clients déjà publiés avec consentement (customer_reviews, modération existante).
 * Tant qu'aucun élément n'est publié, chaque emplacement affiche un état vide honnête, jamais un exemple.
 */
import { CONSENT_CHANNELS, type ConsentChannel } from "./testimonialConsent";

export const TRUST_PAGE_PATHS = { fr: "/preuves-et-confiance", en: "/en/proof-and-trust" } as const;

/** Titres de 65 caractères au plus (test SEO), partagés par la page et le rendu serveur. */
export const TRUST_PAGE_SEO = {
  fr: {
    title: "Preuves et confiance : vérifier 3M | 3M TRAVEL AGENCY",
    description: "Identité légale vérifiable, méthode de vérification des dossiers, résultats et témoignages publiés uniquement avec l'accord écrit des personnes concernées.",
    heading: "Preuves et confiance",
    lead: "Tout ce qu'un partenaire ou un candidat peut vérifier avant de travailler avec 3M : identité légale, méthode, et seulement des résultats publiés avec accord écrit.",
  },
  en: {
    title: "Proof and trust: verify 3M | 3M TRAVEL AGENCY",
    description: "Verifiable legal identity, how candidate files are checked, and results and testimonials published only with the written consent of the people concerned.",
    heading: "Proof and trust",
    lead: "Everything a partner or a candidate can check before working with 3M: legal identity, method, and only results published with written consent.",
  },
} as const;

/** Nature d'un élément de preuve. */
export const TRUST_PROOF_KINDS = ["result", "partner"] as const;
export type TrustProofKind = (typeof TRUST_PROOF_KINDS)[number];

/** Type de résultat obtenu par un candidat (jamais une promesse : un fait passé, accord écrit du candidat à l'appui). */
export const TRUST_RESULT_TYPES = ["visa_obtained", "admission", "job_placement", "permit_obtained", "other"] as const;
export type TrustResultType = (typeof TRUST_RESULT_TYPES)[number];

export const TRUST_RESULT_TYPE_LABELS: Record<TrustResultType, { fr: string; en: string }> = {
  visa_obtained: { fr: "Visa obtenu", en: "Visa obtained" },
  admission: { fr: "Admission obtenue", en: "Admission obtained" },
  job_placement: { fr: "Embauche à l'étranger", en: "Hired abroad" },
  permit_obtained: { fr: "Permis de travail ou de séjour obtenu", en: "Work or residence permit obtained" },
  other: { fr: "Autre résultat", en: "Other result" },
};

/** Type d'organisation partenaire citée (accord écrit de l'organisation obligatoire, logo seulement s'il est expressément autorisé). */
export const TRUST_PARTNER_TYPES = ["employer", "placement_agency", "university", "institution", "other"] as const;
export type TrustPartnerType = (typeof TRUST_PARTNER_TYPES)[number];

export const TRUST_PARTNER_TYPE_LABELS: Record<TrustPartnerType, { fr: string; en: string }> = {
  employer: { fr: "Employeur", en: "Employer" },
  placement_agency: { fr: "Agence de placement", en: "Placement agency" },
  university: { fr: "Établissement d'enseignement", en: "Education institution" },
  institution: { fr: "Institution", en: "Institution" },
  other: { fr: "Partenaire", en: "Partner" },
};

/** Comment le nom d'un candidat apparaît : jamais le nom complet (protection des personnes). */
export const TRUST_NAME_DISPLAYS = ["first_name_initial", "initials", "anonymous"] as const;
export type TrustNameDisplay = (typeof TRUST_NAME_DISPLAYS)[number];

export const TRUST_NAME_DISPLAY_LABELS: Record<TrustNameDisplay, string> = {
  first_name_initial: "Prénom + initiale du nom (ex. « Marie K. »)",
  initials: "Initiales seulement (ex. « M. K. »)",
  anonymous: "Anonyme (« Un candidat accompagné par 3M »)",
};

export const TRUST_PROOF_STATUSES = ["draft", "published", "withdrawn"] as const;
export type TrustProofStatus = (typeof TRUST_PROOF_STATUSES)[number];

export { CONSENT_CHANNELS };
export type { ConsentChannel };

/** Nom affiché d'un candidat selon son choix ; ne renvoie jamais le nom complet. */
export function formatTrustDisplayName(fullName: string, display: TrustNameDisplay, lang: "fr" | "en"): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (display === "anonymous" || parts.length === 0) return lang === "en" ? "A candidate supported by 3M" : "Un candidat accompagné par 3M";
  if (display === "initials") return parts.map((part) => `${part.charAt(0).toUpperCase()}.`).join(" ");
  const [first, ...rest] = parts;
  const initial = rest.length > 0 ? ` ${rest[rest.length - 1].charAt(0).toUpperCase()}.` : "";
  return `${first.charAt(0).toUpperCase()}${first.slice(1)}${initial}`;
}

/** Mois du résultat : AAAA-MM, passé ou mois en cours (jamais un résultat « à venir »). */
export function trustMonthError(value: string, now: Date = new Date()): string | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return "Le mois du résultat doit être au format AAAA-MM.";
  const current = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  if (value > current) return "Un résultat ne peut pas être daté dans le futur.";
  if (value < "2019-01") return "L'agence exerce depuis 2019 : un résultat antérieur n'est pas recevable.";
  return null;
}

const MONTHS = {
  fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
} as const;

export function formatTrustMonth(value: string | null | undefined, lang: "fr" | "en"): string {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  if (!match) return "";
  const month = MONTHS[lang][Number(match[2]) - 1];
  return month ? `${month} ${match[1]}` : "";
}

/** Adresse de logo acceptée : https uniquement (aucun schéma javascript:, data: ou http). */
export function isSafeLogoUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && value.length <= 500;
  } catch {
    return false;
  }
}

/** Élément tel qu'il est exposé publiquement : aucune preuve d'accord, aucun nom complet, aucune note interne. */
export type PublicTrustProof = {
  id: number;
  kind: TrustProofKind;
  /** Résultat : type de résultat ; partenaire : type d'organisation. */
  category: string;
  /** Résultat : nom affiché selon le choix du candidat ; partenaire : nom de l'organisation. */
  displayName: string;
  destination: string | null;
  detail: { fr: string | null; en: string | null };
  quote: { fr: string | null; en: string | null };
  month: string | null;
  logoUrl: string | null;
  website: string | null;
  publishedAt: string | null;
};

/** Sections de méthode (contenu éditorial fixe, aucun chiffre ni nom). */
export const TRUST_METHOD_POINTS = {
  fr: [
    { title: "Pièces vérifiées avant tout envoi", text: "Passeport, diplômes, relevés, attestations : chaque pièce est contrôlée (lisibilité, cohérence avec le CV et le bilan, validité) par un conseiller avant d'être transmise à un employeur, une agence ou un établissement." },
    { title: "Accord écrit du candidat", text: "Aucun profil n'est présenté sans le consentement du candidat. La fiche transmise n'affiche ni son téléphone ni son e-mail : tout contact passe par 3M." },
    { title: "Traductions suivies", text: "Les pièces à traduire sont suivies une par une ; une traduction n'est marquée « vérifiée » qu'après validation par l'équipe." },
    { title: "Traçabilité", text: "Chaque téléchargement de fiche par un partenaire est enregistré, et le candidat est informé du premier accès de chaque organisation." },
  ],
  en: [
    { title: "Documents checked before anything is sent", text: "Passport, diplomas, transcripts, certificates: an adviser checks each document (legibility, consistency with the CV and assessment, validity) before it is forwarded to an employer, an agency or an institution." },
    { title: "Candidate's written consent", text: "No profile is presented without the candidate's consent. The file we forward shows neither phone number nor email address: all contact goes through 3M." },
    { title: "Translations tracked", text: "Documents that need translation are tracked one by one; a translation is only marked “verified” after the team has approved it." },
    { title: "Traceability", text: "Every download of a candidate file by a partner is logged, and the candidate is told when each organisation first accesses it." },
  ],
} as const;

export const TRUST_NEVER_POINTS = {
  fr: [
    "Promettre un visa, une admission ou un emploi : la décision appartient aux autorités, aux établissements et aux employeurs.",
    "Publier un nom, une photo, un logo ou un résultat sans accord écrit.",
    "Demander un paiement en dehors des canaux officiels de 3M.",
    "Transmettre les coordonnées personnelles d'un candidat à un tiers.",
  ],
  en: [
    "Promise a visa, an admission or a job: decisions belong to authorities, institutions and employers.",
    "Publish a name, photo, logo or result without written consent.",
    "Ask for payment outside 3M's official channels.",
    "Pass a candidate's personal contact details on to a third party.",
  ],
} as const;

export const TRUST_TEXT_LIMITS = { name: 160, destination: 100, detail: 240, quote: 600, proof: 500, website: 300 } as const;
