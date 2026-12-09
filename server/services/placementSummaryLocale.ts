import { WORLD_COUNTRY_ROWS } from "../../shared/worldCountries";
import { resolveProcedureKind, type ProcedureKind } from "../../shared/procedureKind";
import type { SummaryRecipient } from "../../shared/placementSummaryRecipients";

/**
 * Langue de la fiche synthèse PDF. Le français reste la langue par défaut (fiche validée et stockée) ; l'anglais est une
 * version d'export, produite à la demande à partir du MÊME brouillon relu : mêmes rubriques, mêmes exclusions (pas de
 * paiement, de score, de note interne, de numéro de passeport ni de point de vigilance ; jamais de téléphone ni d'e-mail du
 * candidat ; identité « prénom + initiale »).
 *
 * Seuls les libellés et les textes fixes sont traduits. Le texte libre (résumé, parcours, compétences…) garde la formulation
 * du candidat et de l'administrateur : aucun mécanisme de traduction automatique n'existe pour ces champs. Les fragments
 * générés par le site lui-même (« À préciser », « 5 ans », « Français B2 », « [coordonnée masquée] »…) sont en revanche
 * rendus en anglais, ainsi que le nom du pays de destination quand il est reconnu.
 */
export const SUMMARY_LOCALES = ["fr", "en"] as const;
export type SummaryLocale = (typeof SUMMARY_LOCALES)[number];

export type SummarySectionTitles = { objective: string; experiences: string; education: string; availability: string; documents: string };

export type SummaryPdfText = {
  documentKind: string;
  dateLocale: string;
  recipientLabels: Record<SummaryRecipient, string>;
  cardLabels: Record<SummaryRecipient, string>;
  titleSuffixes: Record<SummaryRecipient, string>;
  sectionTitles: Record<SummaryRecipient, SummarySectionTitles>;
  candidateCard: string;
  photoMissing: [string, string];
  recipientHeading: string;
  procedureHeading: string;
  bannerComplete: (total: number) => string;
  bannerInProgress: (validated: number, total: number) => string;
  bannerCollecting: string;
  profile: string;
  highlights: string;
  skills: string;
  experienceAndLanguages: string;
  experienceLabel: string;
  languagesLabel: string;
  noDocuments: string;
  contact: string;
  documentTypes: Record<string, string>;
  documentStatuses: Record<string, string>;
};

const FR: SummaryPdfText = {
  documentKind: "Fiche de synthèse candidat",
  dateLocale: "fr-FR",
  recipientLabels: { employeur: "Employeur", admission: "Admission (établissement)", placement: "Agence de placement", autre: "Autre destinataire" },
  cardLabels: { employeur: "EMPLOYEUR", admission: "ADMISSION", placement: "PLACEMENT", autre: "SYNTHESE" },
  titleSuffixes: { employeur: " - Employeur", admission: " - Admission", placement: " - Placement", autre: "" },
  sectionTitles: {
    employeur: { objective: "Poste visé", experiences: "Parcours professionnel", education: "Formation", availability: "Disponibilité", documents: "Pièces du dossier" },
    admission: { objective: "Projet d'études", experiences: "Expérience professionnelle (complément)", education: "Parcours scolaire et diplômes", availability: "Rentrée souhaitée et disponibilité", documents: "Pièces académiques et dossier" },
    placement: { objective: "Objectif de placement", experiences: "Parcours professionnel", education: "Formation", availability: "Disponibilité et mobilité", documents: "Pièces du dossier" },
    autre: { objective: "Objet de la fiche", experiences: "Parcours", education: "Formation", availability: "Disponibilité", documents: "Pièces du dossier" },
  },
  candidateCard: "CARTE CANDIDAT",
  photoMissing: ["Photo d'identité", "non jointe"],
  recipientHeading: "DESTINATAIRE",
  procedureHeading: "PROCÉDURE",
  bannerComplete: (total) => `Dossier complet : ${total} pièce(s) validée(s) par 3M, prêt pour présentation`,
  bannerInProgress: (validated, total) => `Dossier en cours : ${validated} pièce(s) validée(s) sur ${total}`,
  bannerCollecting: "Pièces en cours de collecte",
  profile: "Profil",
  highlights: "Points clés",
  skills: "Compétences",
  experienceAndLanguages: "Expérience et langues",
  experienceLabel: "Expérience",
  languagesLabel: "Langues",
  noDocuments: "Aucune pièce référencée pour le moment.",
  contact: "Contact : 3M TRAVEL AGENCY uniquement. Les coordonnées du candidat sont transmises par l'agence.",
  documentTypes: {},
  documentStatuses: {},
};

const EN: SummaryPdfText = {
  documentKind: "Candidate summary sheet",
  dateLocale: "en-GB",
  recipientLabels: { employeur: "Employer", admission: "Admission (institution)", placement: "Placement agency", autre: "Other recipient" },
  cardLabels: { employeur: "EMPLOYER", admission: "ADMISSION", placement: "PLACEMENT", autre: "SUMMARY" },
  titleSuffixes: { employeur: " - Employer", admission: " - Admission", placement: " - Placement", autre: "" },
  sectionTitles: {
    employeur: { objective: "Target position", experiences: "Professional experience", education: "Education", availability: "Availability", documents: "Application documents" },
    admission: { objective: "Study plan", experiences: "Work experience (additional)", education: "Academic background and degrees", availability: "Intended intake and availability", documents: "Academic and application documents" },
    placement: { objective: "Placement objective", experiences: "Professional experience", education: "Education", availability: "Availability and mobility", documents: "Application documents" },
    autre: { objective: "Purpose of this sheet", experiences: "Background", education: "Education", availability: "Availability", documents: "Application documents" },
  },
  candidateCard: "CANDIDATE CARD",
  photoMissing: ["ID photo", "not attached"],
  recipientHeading: "RECIPIENT",
  procedureHeading: "PROCEDURE",
  bannerComplete: (total) => `Complete file: ${total} document(s) verified by 3M, ready for presentation`,
  bannerInProgress: (validated, total) => `File in progress: ${validated} of ${total} document(s) verified`,
  bannerCollecting: "Documents being collected",
  profile: "Profile",
  highlights: "Key points",
  skills: "Skills",
  experienceAndLanguages: "Experience and languages",
  experienceLabel: "Experience",
  languagesLabel: "Languages",
  noDocuments: "No documents listed yet.",
  contact: "Contact: 3M TRAVEL AGENCY only. The candidate's contact details are provided by the agency.",
  documentTypes: { CV: "CV", Passeport: "Passport", "Diplôme": "Diploma", "Relevé de notes": "Academic transcript", Photo: "Photo", Contrat: "Contract", Autre: "Other" },
  documentStatuses: { "Validé": "Verified", "À corriger": "To be corrected", "En vérification": "Under review" },
};

export const SUMMARY_PDF_TEXT: Record<SummaryLocale, SummaryPdfText> = { fr: FR, en: EN };

export const summaryLocaleOrDefault = (value: unknown): SummaryLocale => (value === "en" ? "en" : "fr");

const PROCEDURE_KIND_EN: Record<ProcedureKind, string> = {
  travail: "Work",
  etudes: "Studies",
  visiteur: "Visitor / temporary stay",
  famille: "Family reunification",
  residence: "Permanent residence / settlement",
  evisa: "e-Visa / electronic authorisation",
  autre: "",
};

const foldKey = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
let countryCodes: Map<string, string> | null = null;
let englishRegions: Intl.DisplayNames | null | undefined;

/** Nom anglais d'un pays saisi en français (« Allemagne » → « Germany »). Valeur inchangée si le pays n'est pas reconnu. */
export function englishCountryName(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return value;
  countryCodes ??= new Map(WORLD_COUNTRY_ROWS.map(([code, name]) => [foldKey(name), code]));
  const code = countryCodes.get(foldKey(trimmed));
  if (!code) return value;
  if (englishRegions === undefined) {
    try { englishRegions = new Intl.DisplayNames(["en"], { type: "region" }); } catch { englishRegions = null; }
  }
  return englishRegions?.of(code) || value;
}

/** Procédure en anglais : type reconnu en anglais, suivi du libellé d'origine (jamais réécrit). */
export function englishProcedure(value: string): string {
  const kind = PROCEDURE_KIND_EN[resolveProcedureKind(value)];
  if (!kind || foldKey(kind) === foldKey(value)) return value;
  return `${kind} (${value})`;
}

/** Fragments produits par le site (pas par le candidat) : traduits pour que la version anglaise ne mêle pas les deux langues. */
export function englishGeneratedText(value: string): string {
  return value
    .replace(/^(?:à|a) préciser$/i, "To be confirmed")
    .replace(/^Profil préparé et suivi par 3M\.$/, "Profile prepared and monitored by 3M.")
    .replace(/\[coordonnée masquée\]/g, "[contact hidden]")
    .replace(/\[identifiant masqué\]/g, "[ID hidden]")
    .replace(/^(\d+(?:[.,]\d+)?) ans?$/, (_, years: string) => `${years} year${Number(years.replace(",", ".")) >= 2 ? "s" : ""}`)
    .replace(/(^|· )Français /g, "$1French ")
    .replace(/(^|· )Anglais /g, "$1English ")
    .replace(/(^|· )Tests : /g, "$1Tests: ")
    .replace(/^Formation : /, "Education: ")
    .replace(/^Compétences : /, "Skills: ");
}
