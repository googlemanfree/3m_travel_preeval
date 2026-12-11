/**
 * Offres d'emploi publiques : adresse lisible (SEO), vue publique sans donnée interne, données structurées JobPosting.
 *
 * Principe : la page publique d'une offre et son prérendu serveur lisent la même vue. Elle ne contient jamais
 * le nom d'un employeur masqué, ni un salaire non publié, ni une note de modération, ni l'identifiant interne d'un employeur.
 * La candidature directe se fait SANS compte : elle ouvre une fiche candidat (évaluation) dans l'administration.
 */
import { CONTRACT_TYPE_LABELS, SALARY_PERIOD_LABELS, VISA_SPONSORSHIP_LABELS, type ContractType, type VisaSponsorship } from "./jobOffers";
import { WORLD_COUNTRY_ROWS } from "./worldCountries";
import { type PublicJobOfferQuestion } from "./jobOfferQuestions";

export const PUBLIC_JOB_OFFERS_PATH = "/offres-emploi";
/** Repère de l'offre dans la fiche candidat (evaluations.acquisitionCampaign) : relie la candidature à l'offre sans migration. */
export const JOB_OFFER_CAMPAIGN_PREFIX = "offre:";
export const DIRECT_APPLICATION_CONSENT_VERSION = "2026-12";
export const DIRECT_APPLICATION_CONSENT_TEXT =
  "J'accepte que 3M TRAVEL AGENCY enregistre ma candidature, me contacte au sujet de ce poste et présente un profil minimal (métier, expérience, études, langues) à l'employeur. Mon nom, ma photo et mes coordonnées ne sont transmis qu'à une étape avancée, avec mon accord. Aucun frais ne m'est demandé pour postuler.";

export type PublicJobOffer = {
  reference: string;
  slug: string;
  path: string;
  title: string;
  employer: string;
  employerHidden: boolean;
  countryCode: string;
  countryName: string;
  city: string | null;
  contractType: ContractType;
  contractLabel: string;
  contractMonths: number | null;
  visaSponsorship: VisaSponsorship;
  visaLabel: string;
  salaryLabel: string | null;
  salary: { min: number; max: number | null; currency: string; period: "hour" | "month" | "year" } | null;
  benefits: string | null;
  languages: Array<{ lang: string; level: string; required?: boolean }>;
  diplomas: Array<{ level: string; field?: string; required?: boolean }>;
  experienceMinYears: number | null;
  startDate: string | null;
  startFlexible: boolean;
  positionsCount: number;
  applicationDeadline: string | null;
  description: string;
  requirements: string | null;
  publishedAt: string | null;
  /** Questions propres à l'offre (sans la réponse attendue, réservée à l'agence). */
  questions: PublicJobOfferQuestion[];
};

type OfferRow = {
  reference: string;
  title: string;
  employerName: string | null;
  hideEmployerName: boolean;
  countryCode: string;
  city: string | null;
  contractType: string;
  contractMonths: number | null;
  visaSponsorship: string;
  salaryMin: string | number | null;
  salaryMax: string | number | null;
  salaryCurrency: string | null;
  salaryPeriod: string | null;
  salaryVisible: boolean;
  benefits: string | null;
  languagesJson: Array<{ lang: string; level: string; required?: boolean }> | null;
  diplomasJson: Array<{ level: string; field?: string; required?: boolean }> | null;
  experienceMinYears: number | null;
  startDate: string | null;
  startFlexible: boolean;
  positionsCount: number;
  applicationDeadline: string | null;
  description: string;
  requirements: string | null;
  publishedAt: Date | string | null;
};

export const HIDDEN_EMPLOYER_LABEL = "Employeur vérifié par l'agence";

export function countryNameFr(code: string): string {
  const upper = code.toUpperCase();
  return WORLD_COUNTRY_ROWS.find((row) => row[0] === upper)?.[1] ?? upper;
}

/** « Aide-soignant(e) H/F — Luxembourg » → « aide-soignant-e-h-f-luxembourg ». */
export function slugifyFr(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

/** Adresse publique : la référence (stable) suivie du titre et du pays (lisibles). Un titre modifié garde la même référence. */
export function jobOfferSlug(offer: { reference: string; title: string; countryCode: string; city?: string | null }): string {
  const words = slugifyFr(`${offer.title} ${offer.city ?? ""} ${countryNameFr(offer.countryCode)}`);
  return `${offer.reference.toLowerCase()}${words ? `-${words}` : ""}`;
}

export const jobOfferPath = (offer: { reference: string; title: string; countryCode: string; city?: string | null }) => `${PUBLIC_JOB_OFFERS_PATH}/${jobOfferSlug(offer)}`;

/** Référence lue au début de l'adresse (/offres-emploi/off-2026-0007-…) ; null si l'adresse n'en contient pas. */
export function referenceFromJobOfferSlug(slug: string): string | null {
  let decoded = slug;
  try { decoded = decodeURIComponent(slug); } catch { /* garde la valeur brute */ }
  const match = /^(off-\d{4}-\d{2,6})(?:-|$)/i.exec(decoded.trim());
  return match ? match[1].toUpperCase() : null;
}

const toNumber = (value: string | number | null) => (value === null || value === "" ? null : Number(value));
const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null);

export function formatSalary(salary: PublicJobOffer["salary"]): string | null {
  if (!salary) return null;
  const amount = (value: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value);
  const range = salary.max && salary.max !== salary.min ? `${amount(salary.min)} à ${amount(salary.max)}` : amount(salary.min);
  return `${range} ${salary.currency} ${SALARY_PERIOD_LABELS[salary.period]}`;
}

export function toPublicJobOffer(offer: OfferRow, questions: PublicJobOfferQuestion[] = []): PublicJobOffer {
  const min = toNumber(offer.salaryMin);
  const salary = offer.salaryVisible && min && offer.salaryCurrency && offer.salaryPeriod
    ? { min, max: toNumber(offer.salaryMax), currency: offer.salaryCurrency, period: offer.salaryPeriod as "hour" | "month" | "year" }
    : null;
  const employerHidden = offer.hideEmployerName || !offer.employerName;
  const contractType = offer.contractType as ContractType;
  const visaSponsorship = offer.visaSponsorship as VisaSponsorship;
  return {
    reference: offer.reference,
    slug: jobOfferSlug(offer),
    path: jobOfferPath(offer),
    title: offer.title,
    employer: employerHidden ? HIDDEN_EMPLOYER_LABEL : (offer.employerName as string),
    employerHidden,
    countryCode: offer.countryCode,
    countryName: countryNameFr(offer.countryCode),
    city: offer.city,
    contractType,
    contractLabel: CONTRACT_TYPE_LABELS[contractType] ?? offer.contractType,
    contractMonths: offer.contractMonths,
    visaSponsorship,
    visaLabel: VISA_SPONSORSHIP_LABELS[visaSponsorship] ?? offer.visaSponsorship,
    salary,
    salaryLabel: formatSalary(salary),
    benefits: offer.benefits,
    languages: offer.languagesJson ?? [],
    diplomas: offer.diplomasJson ?? [],
    experienceMinYears: offer.experienceMinYears,
    startDate: offer.startDate,
    startFlexible: offer.startFlexible,
    positionsCount: offer.positionsCount,
    applicationDeadline: offer.applicationDeadline,
    description: offer.description,
    requirements: offer.requirements,
    publishedAt: iso(offer.publishedAt),
    questions: questions.map(({ id, label, type, required, help, options }) => ({ id, label, type, required, help, options })),
  };
}

export function jobOfferLocationLabel(offer: Pick<PublicJobOffer, "city" | "countryName">): string {
  return offer.city ? `${offer.city}, ${offer.countryName}` : offer.countryName;
}

export function jobOfferSeoTitle(offer: PublicJobOffer): string {
  return `${offer.title} — ${jobOfferLocationLabel(offer)} | Offre d'emploi 3M TRAVEL AGENCY`;
}

export function jobOfferSeoDescription(offer: PublicJobOffer): string {
  const parts = [
    `${offer.contractLabel}${offer.contractMonths ? ` de ${offer.contractMonths} mois` : ""} à ${jobOfferLocationLabel(offer)}`,
    offer.visaLabel,
    offer.salaryLabel,
    "Candidature directe et gratuite, sans création de compte.",
  ].filter(Boolean);
  return `${parts.join(". ")}.`.replace(/\.\./g, ".");
}

const EMPLOYMENT_TYPE: Record<ContractType, string> = { cdi: "FULL_TIME", cdd: "TEMPORARY", seasonal: "TEMPORARY", interim: "TEMPORARY", internship: "INTERN", apprenticeship: "INTERN", freelance: "CONTRACTOR" };
const UNIT_TEXT = { hour: "HOUR", month: "MONTH", year: "YEAR" } as const;

/**
 * Données structurées schema.org/JobPosting (offres d'emploi dans les résultats de recherche).
 * L'employeur masqué est remplacé par l'agence, qui recrute pour son compte ; aucune coordonnée n'y figure.
 */
export function jobPostingStructuredData(offer: PublicJobOffer, origin: string) {
  const url = `${origin}${offer.path}`;
  const validThrough = offer.applicationDeadline ? `${offer.applicationDeadline.slice(0, 10)}T23:59:59Z` : undefined;
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: offer.title,
    description: [offer.description, offer.requirements ? `Profil recherché : ${offer.requirements}` : "", offer.benefits ? `Avantages : ${offer.benefits}` : ""].filter(Boolean).join("\n\n"),
    identifier: { "@type": "PropertyValue", name: "3M TRAVEL AGENCY", value: offer.reference },
    datePosted: (offer.publishedAt ?? new Date().toISOString()).slice(0, 10),
    ...(validThrough ? { validThrough } : {}),
    employmentType: EMPLOYMENT_TYPE[offer.contractType] ?? "OTHER",
    hiringOrganization: offer.employerHidden
      ? { "@type": "Organization", name: "3M TRAVEL AGENCY", sameAs: origin }
      : { "@type": "Organization", name: offer.employer },
    jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", ...(offer.city ? { addressLocality: offer.city } : {}), addressCountry: offer.countryCode } },
    ...(offer.salary ? { baseSalary: { "@type": "MonetaryAmount", currency: offer.salary.currency, value: { "@type": "QuantitativeValue", ...(offer.salary.max ? { minValue: offer.salary.min, maxValue: offer.salary.max } : { value: offer.salary.min }), unitText: UNIT_TEXT[offer.salary.period] } } } : {}),
    ...(offer.experienceMinYears ? { experienceRequirements: { "@type": "OccupationalExperienceRequirements", monthsOfExperience: offer.experienceMinYears * 12 } } : {}),
    totalJobOpenings: offer.positionsCount,
    directApply: true,
    url,
  };
}
