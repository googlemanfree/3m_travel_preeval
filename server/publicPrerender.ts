import { EN_COMMERCIAL_PAGES_VALIDATED } from "@shared/enCommercialPages";
import { OFFICIAL_SITE_ORIGIN } from "./canonicalDomain";
import { PUBLIC_FAQ_ITEMS } from "@shared/publicFaq";
import { getProcedureDisplayTitle, getProcedureFaqItems, getProcedureSeoDescription } from "@shared/procedureSeo";
import { getVerifiedProcedureFee } from "../client/src/data/verifiedProcedureFees";
import { EN_HOME_CENTRAL_AFRICA, EN_HOME_PATHWAYS, EN_HOME_STEPS, EN_HOME_TOOLS } from "../client/src/data/enHomeContent";
import { getPublicDestinationDetail, PUBLIC_DESTINATION_DETAILS } from "../client/src/lib/publicDestinationCatalog";
import { getInstitutionalProcedureSource } from "../client/src/data/institutionalProcedureSources";
import {
  BRAND_PUBLIC_NAME,
  COMPANY_FOUNDER,
  COMPANY_PROFILE,
  GROUP_LEGAL_NAME,
} from "../client/src/lib/companyContacts";
import { OFFICIAL_CONSULAR_PORTALS } from "../client/src/data/officialConsularPortals";
import { evisasDatabaseComplete } from "../client/src/data/evisasDatabaseComplete";
import { getStudyDestinationArticle, studyDestinationArticles } from "../client/src/data/studyDestinationArticles";
import { AGENCY_CHECKS, AGENCY_RED_FLAGS, FAQ_GENERAL_GROUPS } from "../client/src/data/contentCampaign";
import { GUIDES, getGuide } from "../client/src/data/guidesData";
import { EN_AGENCY_CHECKS, EN_AGENCY_RED_FLAGS, EN_FAQ_GROUPS } from "../client/src/data/contentCampaignEn";
import * as campaignPartners from "../client/src/data/contentCampaignPartners";
import * as campaignDocs from "../client/src/data/contentCampaignDocs";
import * as campaignTranslation from "../client/src/data/contentCampaignTranslation";
import * as campaignPages from "../client/src/data/contentCampaignPages";
import { PARTNERS_GUARANTEES, PARTNERS_HERO, PARTNERS_MODEL, PARTNERS_PROCESS, PARTNERS_SEO, PARTNERS_WHY } from "../client/src/data/partnersJourney";
import { getEnglishContentByFrId, type ProcedureEnglishContent } from "../client/src/data/procedures107English";
import { ENGLISH_PROCEDURE_ENTRIES, getEnglishProcedureByEnSlug, getEnglishProcedureByFrId } from "../client/src/lib/englishProcedures";
import { EN_FREE_ASSESSMENT_PATH, EN_FREE_ASSESSMENT_SEO } from "@shared/englishProcedurePages";
import { PROOFS_PAGE_NOTICE, PROOFS_PAGE_PATHS, PROOFS_PAGE_SEO } from "@shared/proofsPage";
import { DESTINATION_DETAILS, DESTINATIONS_SECTION_ID } from "@shared/destinationPosters";
import { PROOF_PHOTOS, proofCountryAnchor, proofCountryLabel, proofDocumentCount, proofsByCountry } from "../client/src/data/proofPhotos";
import { TRUST_METHOD_POINTS, TRUST_NEVER_POINTS, TRUST_PAGE_PATHS, TRUST_PAGE_SEO } from "@shared/trustProofs";
import { translateString, type Dictionary } from "../client/src/i18n/domTranslator";
import frToEnDictionary from "../client/src/i18n/frToEn.json";

/** Dictionnaire du site (même source que la traduction affichée) : sert au contenu serveur des fiches anglaises sans texte rédigé. */
const SITE_DICTIONARY: Dictionary = new Map(Object.entries(frToEnDictionary as Record<string, string>));
/** Traduction d'un texte de fiche ; null si le dictionnaire ne le connaît pas (jamais de français sur une adresse /en). */
const toEnglish = (text: string): string | null => translateString(text, SITE_DICTIONARY);
import { PRERENDER_SNAPSHOTS } from "./prerenderSnapshots.generated";
import { getCataloguedDestinationImage } from "../client/src/data/premiumVisuals";
import { getDestination20 } from "../client/src/data/destinations20";
import { getFormationFaqItems } from "../client/src/data/formationFaq";
import { mergedFormationSlugForProcedure, procedurePagePath, REDIRECTED_PROCEDURE_IDS } from "../shared/procedurePageRedirects";
import { DESTINATION_OFFICIAL_SOURCES } from "../client/src/data/destinationOfficialSources";
import { getServiceVisual } from "../client/src/data/premiumVisuals";
import {
  countryResourceLead,
  getCountryResourcePage,
  listCountryResourcePages,
  primaryEvalProjectForPage,
} from "@shared/countryResourceCatalog";
import { normalizePublicEvaluationProject } from "@shared/evaluationFormRequirements";
import { clampSeoDescription, clampSeoTitle } from "../client/src/lib/seoText";
import { PATHWAY_LABELS, ROUTE_TYPE_LABELS, STEP_ACTOR_LABELS, OFFER_REQUIREMENT_LABELS } from "@shared/countryCatalog";
import { guideCodeForSlug, guideCountryName, guidePath } from "@shared/countryGuides";
import { getCountryGuide, getCountryGuides, type CountryGuide } from "./services/countryGuidesSnapshot";
import { getPublicJobOffer, getPublicJobOffers } from "./services/jobOffersSnapshot";
import { PUBLIC_JOB_OFFERS_PATH, jobOfferLocationLabel, jobOfferSeoDescription, jobOfferSeoTitle, jobPostingStructuredData, referenceFromJobOfferSlug, type PublicJobOffer } from "@shared/publicJobOffers";
import { BRAND_OWNERSHIP_EN, BRAND_OWNERSHIP_FR, LEGAL_ENTITY, LEGAL_IDS_FR, SINCE_STATEMENT_FR } from "@shared/legalIdentity";
import { ADMISSION_CORRIDOR_STEPS, UNIVERSITY_PAGE_PATHS, UNIVERSITY_PAGE_SEO, UNIVERSITY_PARTNERSHIP_FORM_ANCHOR } from "@shared/universityPartnership";

const LOCAL_BUSINESS_STRUCTURED_DATA = {
  "@type": "TravelAgency",
  "@id": `${OFFICIAL_SITE_ORIGIN}/#localbusiness`,
  name: BRAND_PUBLIC_NAME,
  legalName: COMPANY_PROFILE.legalName,
  alternateName: [COMPANY_PROFILE.legalDisplayName, GROUP_LEGAL_NAME],
  url: COMPANY_PROFILE.website,
  email: COMPANY_PROFILE.publicEmail,
  founder: {
    "@type": "Person",
    "@id": `${OFFICIAL_SITE_ORIGIN}/about#aureol-donfack`,
    name: COMPANY_FOUNDER.name,
    jobTitle: `${COMPANY_FOUNDER.jobTitle} — ${GROUP_LEGAL_NAME}`,
  },
  parentOrganization: {
    "@type": "Organization",
    name: GROUP_LEGAL_NAME,
  },
  telephone: [
    COMPANY_PROFILE.offices.cameroon.phoneDisplay,
    COMPANY_PROFILE.offices.cameroon.whatsappDisplay,
    COMPANY_PROFILE.offices.ottawa.whatsappDisplay,
  ],
  openingHoursSpecification: [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
      opens: "08:00",
      closes: "18:00",
    },
  ],
  contactPoint: [
    {
      "@type": "ContactPoint",
      telephone: COMPANY_PROFILE.offices.cameroon.phoneDisplay,
      contactType: "customer service",
      areaServed: "CM",
      hoursAvailable: "Mo-Sa 08:00-18:00",
    },
    {
      "@type": "ContactPoint",
      telephone: COMPANY_PROFILE.offices.cameroon.whatsappDisplay,
      contactType: "customer service",
      areaServed: "CM",
    },
    {
      "@type": "ContactPoint",
      telephone: COMPANY_PROFILE.offices.ottawa.whatsappDisplay,
      contactType: "customer service",
      areaServed: "CA",
    },
  ],
  address: {
    "@type": "PostalAddress",
    streetAddress: COMPANY_PROFILE.offices.cameroon.addressLines.join(", "),
    addressLocality: "Yaoundé",
    addressCountry: "CM",
  },
  areaServed: { "@type": "City", name: "Yaoundé" },
  identifier: [
    { "@type": "PropertyValue", propertyID: "RCCM", value: COMPANY_PROFILE.legalIdentifiers.registration },
    { "@type": "PropertyValue", propertyID: "NIU", value: COMPANY_PROFILE.legalIdentifiers.taxpayerId },
  ],
};

/** Pages d'offre qui décrivent un service (données structurées « Service », sans prix ni promesse). */
const SERVICE_PAGE_PATHS = ["/etudes", "/travail", "/services"];

const ORIGIN = OFFICIAL_SITE_ORIGIN;
const SITE = BRAND_PUBLIC_NAME;
const LEGAL = LEGAL_IDS_FR;
const SOCIAL_IMAGE_ALT = `Aperçu ${BRAND_PUBLIC_NAME}`;
/** Métadonnées d'accueil courtes, descriptives et alignées sur les recherches locales et internationales. */
const HOME_TITLE = `${BRAND_PUBLIC_NAME} | Agence de voyage, visas et mobilité`;
const HOME_DESCRIPTION = `Agence de voyage à Yaoundé et Ottawa : billets, hôtels, visas, études à l’étranger et préparation de dossiers de mobilité internationale.`;
/** Logo stable (image carrée du site) : le logo des données structurées ne doit pas être l'image de partage, qui change à chaque page. */
const LOGO_URL = `${OFFICIAL_SITE_ORIGIN}/icon-512.png`;
/** Portrait SEO du fondateur — Meta / Google doivent identifier Aureol DONFACK ↔ 3M GROUP SARL. */
const FOUNDER = {
  name: COMPANY_FOUNDER.name,
  givenName: COMPANY_FOUNDER.givenName,
  familyName: COMPANY_FOUNDER.familyName,
  jobTitle: `${COMPANY_FOUNDER.jobTitle} — ${GROUP_LEGAL_NAME}`,
  organization: GROUP_LEGAL_NAME,
  brand: BRAND_PUBLIC_NAME,
  legalOperatingName: COMPANY_PROFILE.legalName,
  imageHd: `${ORIGIN}${COMPANY_FOUNDER.imageHd}`,
  imageJpg: `${ORIGIN}${COMPANY_FOUNDER.imageJpg}`,
  imageWebp: `${ORIGIN}${COMPANY_FOUNDER.imageWebp}`,
  imageSquare: `${ORIGIN}${COMPANY_FOUNDER.imageSquare}`,
  imageAlt: COMPANY_FOUNDER.imageAlt,
  aboutUrl: `${ORIGIN}${COMPANY_FOUNDER.aboutPath}`,
  description: COMPANY_FOUNDER.description,
} as const;

const ORGANIZATION_ALTERNATE_NAMES = [
  GROUP_LEGAL_NAME,
  COMPANY_PROFILE.legalName,
  BRAND_PUBLIC_NAME,
] as const;
// WhatsApp, Facebook et LinkedIn n'affichent pas les images SVG : l'image de partage
// par défaut est un vrai JPEG 1200x630 (généré par scripts/make-og-image.mjs).
// La route dynamique /api/og (SVG) est conservée pour les anciens liens déjà partagés.
const DEFAULT_SOCIAL_IMAGE = `${ORIGIN}/partage/3m-partage-1200x630.jpg`;

type PublicMeta = {
  title: string;
  description: string;
  heading: string;
  lead: string;
  keywords?: string[];
  noindex?: boolean;
};

const procedureMetaForPath = (path: string): PublicMeta | undefined => {
  const match = path.match(/^\/(?:procedures|destinations)\/([^/]+)$/);
  if (!match) return undefined;

  let requestedId = match[1];
  try {
    requestedId = decodeURIComponent(requestedId);
  } catch {
    // Une URL mal encodée retombe sur le comportement de page introuvable.
  }

  const procedure = getPublicDestinationDetail(requestedId)?.procedure;
  if (!procedure) return undefined;

  const projectLabel = procedure.visaType === "etudes" ? "études" : procedure.visaType === "visiteur" ? "visiteur" : "travail";
  const displayTitle = getProcedureDisplayTitle(procedure);
  const fullTitle = `${displayTitle} | ${SITE}`;
  return {
    title: fullTitle,
    // Même description que la page affichée (source unique dans shared/procedureSeo.ts), frais vérifiés compris.
    description: clampSeoDescription(getProcedureSeoDescription(procedure, "fr", getVerifiedProcedureFee(procedure.id))),
    heading: displayTitle,
    lead: `Consultez les étapes de préparation, les documents à prévoir et les ressources associées à votre projet ${projectLabel} vers ${procedure.name}, avec un accompagnement 3M TRAVEL AGENCY à distance.`,
    keywords: [`visa ${procedure.name}`, `${projectLabel} ${procedure.name}`, `procédure ${procedure.name}`, projectLabel, "mobilité internationale", "Afrique", "3M TRAVEL AGENCY"],
  };
};

const procedureMetaForPathEn = (path: string): PublicMeta | undefined => {
  const match = path.match(/^\/en\/(?:procedures|destinations)\/([^/]+)$/);
  if (!match) return undefined;

  let enSlug = match[1];
  try {
    enSlug = decodeURIComponent(enSlug);
  } catch {
    // Malformed URL falls back to not-found behaviour.
  }

  // Toutes les fiches ayant une version anglaise (texte rédigé en anglais ou fiche traduite par le dictionnaire du site).
  const englishContent = getEnglishProcedureByEnSlug(enSlug);
  const procedure = englishContent ? getPublicDestinationDetail(englishContent.frId)?.procedure : undefined;
  if (!englishContent || !procedure) return undefined;

  const displayTitle = getProcedureDisplayTitle({ name: englishContent.name, visaType: procedure.visaType }, "en");
  const projectLabelEn = procedure.visaType === "etudes" ? "study" : procedure.visaType === "visiteur" ? "visitor" : "work";
  return {
    title: `${displayTitle} | ${SITE}`,
    description: clampSeoDescription(getProcedureSeoDescription({ name: englishContent.name, visaType: procedure.visaType }, "en", getVerifiedProcedureFee(procedure.id))),
    heading: displayTitle,
    lead: `Review the preparation steps, documents to gather, and related resources for your ${projectLabelEn} project to ${englishContent.name}, with remote support from 3M TRAVEL AGENCY.`,
    keywords: [`${englishContent.name} visa`, `${projectLabelEn} visa ${englishContent.name}`, `${englishContent.name} procedure`, projectLabelEn, "international mobility", "Africa", "3M TRAVEL AGENCY"],
  };
};

// Les noms de pays très longs (« République démocratique du Congo ») font sortir le titre
// des 30-60 caractères : on retient la première variante qui tient.
const fitTitle = (candidates: string[]) => candidates.find((candidate) => candidate.length >= 30 && candidate.length <= 60) ?? candidates[candidates.length - 1];

export const evisaMetaForPath = (path: string): PublicMeta | undefined => {
  const match = path.match(/^\/evisa\/([^/]+)$/);
  if (!match) return undefined;
  const destination = evisasDatabaseComplete.find((entry) => entry.id === match[1]);
  if (!destination) return undefined;
  return {
    title: fitTitle([`${destination.country} e‑Visa | ${SITE}`, `${destination.country} e‑Visa | 3M TRAVEL AGENCY`]),
    description: `Repères e‑Visa pour ${destination.country} : type, documents, délais et portail officiel à vérifier avant toute démarche.`,
    keywords: [`e‑Visa ${destination.country}`, `visa ${destination.country}`, "e‑Visa Cameroun", "3M TRAVEL AGENCY"],
    heading: `e‑Visa ${destination.country}`,
    lead: `Consultez les repères disponibles pour ${destination.country} et vérifiez toujours l’éligibilité, les frais et les conditions sur le portail officiel.`,
  };
};

const studyArticleForPath = (path: string) => {
  const match = path.match(/^\/blog\/etudes\/([^/]+)$/);
  return match ? getStudyDestinationArticle(match[1]) : undefined;
};

// Paires FR<->EN pour l'émission des balises hreflang, limitées aux pages
// effectivement traduites dans ce premier lot bilingue.
const HREFLANG_PAIRS: Record<string, string> = {
  "/": "/en",
  "/en": "/",
  "/faq": "/en/faq",
  "/en/faq": "/faq",
  "/verifier-une-agence": "/en/verify-an-agency",
  "/en/verify-an-agency": "/verifier-une-agence",
  "/recruter-des-talents-africains": "/en/hire-african-talent",
  "/en/hire-african-talent": "/recruter-des-talents-africains",
  "/partenaires": "/en/partners",
  "/en/partners": "/partenaires",
  [UNIVERSITY_PAGE_PATHS.fr]: UNIVERSITY_PAGE_PATHS.en,
  [UNIVERSITY_PAGE_PATHS.en]: UNIVERSITY_PAGE_PATHS.fr,
  [PROOFS_PAGE_PATHS.fr]: PROOFS_PAGE_PATHS.en,
  [PROOFS_PAGE_PATHS.en]: PROOFS_PAGE_PATHS.fr,
  [TRUST_PAGE_PATHS.fr]: TRUST_PAGE_PATHS.en,
  [TRUST_PAGE_PATHS.en]: TRUST_PAGE_PATHS.fr,
};
if (EN_COMMERCIAL_PAGES_VALIDATED) {
  Object.assign(HREFLANG_PAIRS, {
    "/tarifs": "/en/pricing",
    "/en/pricing": "/tarifs",
    "/contact": "/en/contact",
    "/en/contact": "/contact",
    "/procedures": "/en/procedures",
    "/en/procedures": "/procedures",
  });
}
Object.assign(HREFLANG_PAIRS, {
  "/outils/liste-de-pieces": "/en/outils/liste-de-pieces",
  "/en/outils/liste-de-pieces": "/outils/liste-de-pieces",
  "/outils/budget-mobilite": "/en/outils/budget-mobilite",
  "/en/outils/budget-mobilite": "/outils/budget-mobilite",
  "/outils/parcours-mobilite": "/en/outils/parcours-mobilite",
  "/en/outils/parcours-mobilite": "/outils/parcours-mobilite",
  "/canada/crs": "/en/canada/crs",
  "/en/canada/crs": "/canada/crs",
  "/afrique-centrale": "/en/afrique-centrale",
  "/en/afrique-centrale": "/afrique-centrale",
  "/application": "/en/application",
  "/en/application": "/application",
  "/accessibilite": "/en/accessibilite",
  "/en/accessibilite": "/accessibilite",
  "/etudes": "/en/etudes",
  "/en/etudes": "/etudes",
  "/travail": "/en/travail",
  "/en/travail": "/travail",
  "/services": "/en/services",
  "/en/services": "/services",
  "/evisas": "/en/evisas",
  "/en/evisas": "/evisas",
});
// Chaque fiche procédure publique et sa version anglaise (les fiches regroupées par redirection n'ont pas de version anglaise).
for (const entry of ENGLISH_PROCEDURE_ENTRIES) {
  HREFLANG_PAIRS[entry.frPath] = entry.enPath;
  HREFLANG_PAIRS[entry.enPath] = entry.frPath;
}

// Pages personnelles ou transactionnelles : shell 200 non indexable, absent du sitemap.
const privateShell = (heading: string, description: string, lead = "Cette page est liée à une démarche personnelle et n’est pas indexée."): PublicMeta => ({
  title: `${heading} | ${SITE}`,
  description,
  heading,
  lead,
  noindex: true,
});

/** Guides pratiques : un hub et une page par guide, générés depuis client/src/data/guidesData.ts. */
const GUIDE_PAGES: Record<string, PublicMeta> = {
  "/guides": { title: `Guides pratiques mobilité | ${SITE}`, description: "Documents, calendrier, financement, budget, premières démarches et vocabulaire : les guides pratiques pour préparer un projet de mobilité.", heading: "Guides pratiques", lead: "Des repères simples pour les points qui bloquent le plus souvent un dossier, sans promesse de résultat." },
  "/en/faq": { title: `Frequently asked questions | ${SITE}`, description: "Free assessment, fees, documents, timelines, security, visas and e-Visa: answers to the questions most often asked before starting a mobility project.", heading: "Frequently asked questions", lead: "Clear answers before you start your international mobility project, with no promise of results: decisions belong to authorities, schools and employers." },
  "/en/pricing": { title: `Fees and pricing | ${SITE}`, description: "Indicative agency fees by type of service, written quote before any commitment, third-party costs not included.", heading: "Understand our fees before you commit", lead: "Indicative agency fees to help you place your project before contacting us. A written quote confirms the scope; third-party costs are always shown separately.", noindex: !EN_COMMERCIAL_PAGES_VALIDATED },
  "/en/contact": { title: `Contact us | ${SITE}`, description: "Offices in Yaoundé and Ottawa, WhatsApp, email and opening hours. An adviser replies within 24 working hours.", heading: "Talk to an adviser", lead: "Write to us on WhatsApp or by email. An adviser replies within 24 working hours.", noindex: !EN_COMMERCIAL_PAGES_VALIDATED },
  "/en/procedures": { title: `Procedures by destination | ${SITE}`, description: "Steps, documents and key points by destination for visas, study abroad and work. Free assessment before any commitment.", heading: "Procedures by destination", lead: "Each procedure is adapted to the destination: main steps, documents to prepare and points to check with the official authority.", noindex: !EN_COMMERCIAL_PAGES_VALIDATED },
  "/en/verify-an-agency": { title: `Check an agency before paying | ${SITE}`, description: "Signs of a fraudulent offer, checks to make before paying a visa, study or job agency, and what 3M TRAVEL AGENCY commits to doing and never doing.", heading: "Check an agency before paying", lead: "An “assured” visa, job or admission is the most common sign of a scam: here is how to check before you pay." },
  ...Object.fromEntries(GUIDES.map((guide): [string, PublicMeta] => [`/guides/${guide.slug}`, { title: `${guide.seoTitle} | ${SITE}`, description: guide.description, heading: guide.title, lead: guide.lead }])),
};

/**
 * Fiches « formation & travail qualifié » encore servies par DestinationFormationPage
 * (client/src/App.tsx) : uniquement les destinations sans fiche procédure travail.
 * Les autres ont été fusionnées dans /procedures/<pays>-travail et redirigent en 301
 * (shared/procedurePageRedirects.ts). Titre et description reprennent ceux de la page affichée.
 */
export const FORMATION_PAGE_SLUGS = [
  "belgique", "emirats", "arabie-saoudite", "coree-du-sud", "japon",
] as const;

const FORMATION_PAGES: Record<string, PublicMeta> = Object.fromEntries(
  FORMATION_PAGE_SLUGS.flatMap((slug): [string, PublicMeta][] => {
    const destination = getDestination20(slug);
    if (!destination) return [];
    return [[`/procedures/${slug}`, {
      title: clampSeoTitle(`${destination.name} : formation et travail | ${SITE}`),
      description: clampSeoDescription(`${destination.dispositif} Repères sur le visa, les secteurs porteurs et l'accompagnement ${SITE} depuis Yaoundé pour ${destination.name}.`),
      keywords: [`visa ${destination.name}`, `formation ${destination.name}`, `travail qualifié ${destination.name}`, ...destination.secteurs.slice(0, 2), SITE],
      heading: `${destination.name} : formation et travail qualifié`,
      lead: `${destination.visa} ${destination.etapesCles}`,
    }]];
  }),
);

export const PUBLIC_PAGES: Record<string, PublicMeta> = {
  ...FORMATION_PAGES,
  ...GUIDE_PAGES,
  // Page dédiée ProcedureLuxembourg (procédure officielle et alertes fraude ADEM),
  // distincte de la fiche générique /procedures/luxembourg-travail.
  "/procedures/luxembourg": { title: `Luxembourg : visa travail et anti-arnaque | ${SITE}`, description: "Visa de travail au Luxembourg : démarches officielles, consulat compétent au Cameroun, alertes de fraude ADEM et documents à préparer.", keywords: ["visa Luxembourg", "travail Luxembourg", "ADEM", "arnaque emploi Luxembourg", SITE], heading: "Luxembourg : procédure officielle et anti-arnaque", lead: "Démarches encadrées pour les ressortissants de pays tiers, représentation consulaire officielle à Yaoundé et signaux d’alerte à connaître avant tout paiement." },
  "/en": {
    title: `3M TRAVEL AGENCY | International Mobility from Africa`,
    description: "3M TRAVEL AGENCY supports African candidates’ international mobility — visas, study abroad and travel — with remote follow-up and offices in Yaoundé and Ottawa.",
    keywords: ["visa Africa", "Canada work visa", "study in France", "international mobility", "remote support", "3M TRAVEL AGENCY"],
    heading: "Your international mobility project, prepared with method",
    lead: "3M TRAVEL AGENCY supports candidates across Africa with remote follow-up. Decisions by authorities, employers and external partners remain independent of the agency.",
  },
  "/": { title: HOME_TITLE, description: HOME_DESCRIPTION, keywords: ["agence de voyage Yaoundé", "visas Cameroun", "études à l'étranger", "mobilité internationale", "billets d'avion", "hôtels", "3M TRAVEL AGENCY"], heading: "3M TRAVEL AGENCY : agence de voyage, visas et mobilité internationale", lead: "Billets, hôtels, visas et préparation de dossiers pour les études et la mobilité internationale, depuis Yaoundé et Ottawa — avec une évaluation claire et un suivi traçable." },
  "/canada": { title: `Visa et immigration Canada | ${SITE}`, description: "Préparez votre projet Canada avec des informations officielles et un accompagnement administratif documenté, sans promesse de résultat.", keywords: ["visa Canada", "immigration Canada", "permis de travail", "études au Canada", "3M TRAVEL AGENCY"], heading: "Démarches Canada", lead: "Préparez votre projet avec des informations vérifiables, sans promesse d’admission, d’emploi ou de résidence." },
  "/canada/crs": { title: `Calculatrice CRS Canada | ${SITE}`, description: "Calculez votre score indicatif du Système de classement global pour Entrée express, avec les quatre compétences linguistiques et les repères officiels IRCC.", keywords: ["calculatrice CRS", "score CRS Canada", "Entrée express", "CLB", "NCLC", "IRCC"], heading: "Calculatrice CRS Canada", lead: "Saisissez votre profil et vos résultats linguistiques pour obtenir une estimation indicative du score CRS. Le résultat officiel dépend d’IRCC et de votre profil Entrée express." },
  "/schengen": { title: `Espace Schengen | ${SITE}`, description: "Repères administratifs pour les projets de visa et de mobilité vers l’espace Schengen.", heading: "Démarches Schengen", lead: "Les exigences varient selon le pays et la situation individuelle ; les liens institutionnels sont prioritaires." },
  "/hotels": { title: `Hôtels et séjours | ${SITE}`, description: "Ancien accès aux services hôteliers de 3M TRAVEL AGENCY, redirigé vers le parcours tourisme.", heading: "Hôtels et séjours", lead: "Redirection vers le parcours tourisme de 3M TRAVEL AGENCY.", noindex: true },
  "/visa-etudes": { title: `Études à l’international | ${SITE}`, description: "Ancien accès au parcours études, redirigé vers la page canonique des études.", heading: "Études à l’international", lead: "Redirection vers le parcours études de 3M TRAVEL AGENCY.", noindex: true },
  "/etudes": { title: `Visa études à l’international | ${SITE}`, description: "Accompagnement documenté pour les projets d’études à l’international et les dossiers associés.", heading: "Projet d’études à l’international", lead: "L’admission et les décisions consulaires relèvent exclusivement des établissements et autorités compétents." },
  "/visa-travail": { title: `Travail à l’international | ${SITE}`, description: "Ancien accès au parcours travail, redirigé vers la page canonique du visa travail.", heading: "Travail à l’international", lead: "Redirection vers le parcours travail de 3M TRAVEL AGENCY.", noindex: true },
  "/travail": { title: `Visa travail & mobilité professionnelle | ${SITE}`, description: "Corridor Afrique → Canada, Europe et Golfe : évaluation, dossier employeur et préparation des autorisations de travail.", heading: "Projet travail à l’international", lead: "L’emploi et les décisions de visa relèvent exclusivement des employeurs et autorités compétents." },
  "/ambassador-program": { title: `Programme Ambassadeur | ${SITE}`, description: "Rejoignez le programme Ambassadeur de 3M TRAVEL AGENCY, partagez des liens de parrainage et suivez les dossiers éligibles depuis Yaoundé.", keywords: ["programme ambassadeur", "parrainage visa", "3M TRAVEL AGENCY", "commission parrainage"], heading: "Programme Ambassadeur 3M TRAVEL AGENCY", lead: "Présentez nos services à votre réseau avec un code de parrainage traçable ; les commissions dépendent des dossiers et paiements effectivement confirmés." },
  "/tourisme": { title: `Tourisme, hôtels et séjours | ${SITE}`, description: "Préparez un séjour avec des repères de destination, des hébergements et une demande de devis accompagnée.", heading: "Tourisme et séjours sur mesure", lead: "Les disponibilités, fournisseurs et tarifs sont confirmés par l’agence avant toute réservation." },
  "/assurance": { title: `Assurance voyage | ${SITE}`, description: "Préparez une demande d’assurance voyage avec un circuit administratif documenté et une validation humaine.", heading: "Assurance voyage", lead: "La couverture, les garanties et le tarif final dépendent du fournisseur et des informations validées." },
  "/traduction/order": { title: `Traduction certifiée | ${SITE}`, description: "Déposez une demande de traduction certifiée avec un parcours documentaire sécurisé.", heading: "Demande de traduction certifiée", lead: "Le délai, le prix et la recevabilité dépendent du document, des langues et du traducteur compétent." },
  "/cni-passeport": { title: `CNI et passeport | ${SITE}`, description: "Demande, renouvellement, perte ou vol de carte nationale d’identité ou de passeport : préparation du dossier et suivi avec 3M TRAVEL AGENCY à Yaoundé.", heading: "CNI et passeport", lead: "Les frais officiels, les délais et la décision de délivrance relèvent de l’administration ; 3M prépare et suit votre dossier sans garantir de résultat." },
  "/paiement": { title: `Moyens de paiement | ${SITE}`, description: "Carte, Mobile Money, virement bancaire, dépôt sur le numéro de l’agence ou paiement en agence à Yaoundé : tous les moyens de règlement de 3M TRAVEL AGENCY.", heading: "Moyens de paiement", lead: "Payez en ligne dès que la passerelle est activée, ou par virement, dépôt Mobile Money ou en agence. Un paiement n’est pris en compte qu’après confirmation de réception par l’agence ; vérifiez toujours les coordonnées sur cette page." },
  "/services": { title: `Tous nos services | ${SITE}`, description: "Études, travail, immigration, visas, billets, assurance, CNI, passeport et e-Visa : les services internationaux de 3M TRAVEL AGENCY depuis Yaoundé et Ottawa.", heading: "Tous les services de 3M TRAVEL AGENCY", lead: "Mobilité internationale, travel et démarches administratives : un interlocuteur structure votre dossier. Les décisions appartiennent aux autorités et prestataires ; 3M prépare et suit sans garantir de résultat." },
  "/afrique-centrale": { title: `Mobilité depuis l’Afrique centrale | ${SITE}`, description: "Études, travail, voyage et visas depuis le Cameroun, le Gabon, le Congo, la RDC, le Tchad : évaluation gratuite, dossier suivi à distance, honoraires en FCFA.", heading: "Votre mobilité internationale, depuis l’Afrique centrale", lead: "Évaluation gratuite, dossier préparé pièce par pièce, suivi à distance en français et honoraires clairs en FCFA. Bureaux à Yaoundé et Ottawa. Aucun résultat n’est garanti : la décision finale appartient aux autorités, aux établissements et aux employeurs." },
  "/formation": { title: `Nos formations | ${SITE}`, description: "Découvrez les programmes de formation et d’orientation proposés par 3M TRAVEL AGENCY.", heading: "Formation et orientation", lead: "Les contenus sont présentés à titre d’information ; chaque inscription est confirmée selon les conditions applicables." },
  "/blog": { title: `Ressources mobilité internationale | ${SITE}`, description: "Guides et articles pratiques sur les démarches de mobilité internationale.", heading: "Ressources et guides", lead: "Consultez nos contenus de préparation et complétez-les avec les sources officielles de votre destination." },
  "/procedures": { title: `Procédures & destinations | ${SITE}`, description: "Annuaire des procédures de mobilité : étapes, documents et repères par destination. Évaluation gratuite, sans compte obligatoire.", keywords: ["procédures visa", "documents visa", "mobilité internationale", "dossier immigration", "évaluation sans compte", "3M TRAVEL AGENCY"], heading: "Procédures par destination", lead: "Chaque procédure est adaptée à la destination. Démarrez l’évaluation gratuite sans compte ; créez un compte pour enregistrer le dossier et suivre les pièces." },
  "/evisas": { title: `Services e-Visa | ${SITE}`, description: "Préparation et suivi des demandes d’e-Visa avec circuit documentaire sécurisé.", heading: "Services e-Visa", lead: "La décision de délivrance relève de l’autorité compétente ; les documents sont traités avec traçabilité." },
  "/tarifs": { title: `Tarifs et honoraires | ${SITE}`, description: "Honoraires indicatifs, étapes de paiement, et résumé public d’annulation/remboursement avant engagement (protocole signé).", heading: "Tarifs et transparence", lead: "Les frais externes et décisions partenaires sont présentés avant engagement lorsqu’ils sont connus. Résumé public des cas d’annulation et de remboursement ci-dessous, avant tout paiement." },
  "/avis": { title: `Avis et retours | ${SITE}`, description: "Retours publiés après modération et informations de transparence de 3M TRAVEL AGENCY.", heading: "Avis et transparence", lead: "Les retours sont traités avec modération ; aucun résultat individuel n’est garanti." },
  "/contact": { title: `Nous contacter | ${SITE}`, description: "Contact 3M TRAVEL AGENCY : WhatsApp Yaoundé +237 694 292 843 (canal principal), fixe +237 620 996 045 (appels), Ottawa sur rendez-vous.", keywords: ["contact 3M TRAVEL AGENCY", "agence visa Yaoundé", "WhatsApp Yaoundé", "agence voyage Cameroun", "Ottawa"], heading: "Contacter 3M TRAVEL AGENCY", lead: "Canal principal Yaoundé : WhatsApp +237 694 292 843 (messages, dossiers). Fixe +237 620 996 045 pour les appels vocaux uniquement. Ottawa : WhatsApp secondaire sur rendez-vous." },
  "/consultation": { title: `Prendre rendez-vous | ${SITE}`, description: "Demandez une consultation avec un conseiller 3M TRAVEL AGENCY : indiquez votre projet et votre pays cible, l’équipe vous recontacte sous 24 à 48 h ouvrées.", keywords: ["rendez-vous conseiller", "consultation visa", "consultation immigration", "agence visa Yaoundé", "3M TRAVEL AGENCY"], heading: "Prendre rendez-vous avec un conseiller", lead: "Indiquez votre projet et votre pays de destination ; un conseiller vous recontacte pour cadrer votre démarche, sans engagement ni promesse de résultat." },
  "/about": {
    title: `Aureol DONFACK, fondateur PDG 3M GROUP SARL | ${SITE}`,
    description:
      "Aureol DONFACK, fondateur et PDG de 3M GROUP SARL : direction de l’agence, engagements de transparence et accompagnement mobilité à Yaoundé.",
    keywords: [
      "Aureol DONFACK",
      "Aureol DONFACK fondateur",
      "fondateur 3M GROUP SARL",
      "PDG 3M GROUP SARL",
      "3M GROUP SARL",
      "3M TRAVEL AGENCY",
      "agence voyage Yaoundé",
    ],
    heading: "Aureol DONFACK, fondateur et PDG de 3M GROUP SARL",
    lead: "Aureol DONFACK dirige 3M GROUP SARL et 3M TRAVEL AGENCY. Notre rôle est d’accompagner la préparation administrative des projets de mobilité internationale ; les décisions externes restent indépendantes.",
  },
  "/politique-confidentialite": {
    title: `Politique de confidentialité | ${SITE}`,
    description: "Qui consulte vos documents, données collectées, finalités, durée de conservation, sécurité, cookies techniques et droits d’accès ou de suppression.",
    heading: "Confidentialité et données",
    lead: "Politique complète : vos documents ne sont pas publics — consultation limitée à votre compte (Mon espace) et à l’équipe 3M affectée ; conservation pendant le traitement puis archivage jusqu’à 5 ans après clôture ; données d’identité, coordonnées et pièces d’immigration utilisées uniquement pour l’évaluation et le suivi ; droits d’accès, rectification et suppression via hello@3mtravelagency.com. Le détail des sections suit ci-dessous.",
  },
  "/mentions-legales": {
    title: `Mentions légales | ${SITE}`,
    description: "Mentions légales 3M TRAVEL AGENCY : éditeur, RCCM et NIU, directeur de publication, hébergeur et contact.",
    heading: "Mentions légales",
    lead: "Éditeur 3M GROUP SARL (enseigne 3M TRAVEL AGENCY), SARL unipersonnelle, RCCM CM-NSI-01-2026-B13-01038, NIU M092618996818Q.",
  },
  "/conditions-utilisation": { title: `Conditions d’utilisation | ${SITE}`, description: "Conditions d’utilisation des services et informations de responsabilité.", heading: "Conditions d’utilisation", lead: "Les services d’accompagnement ne remplacent ni les autorités compétentes ni les décisions de partenaires externes." },
  "/accessibilite": { title: `Accessibilité | ${SITE}`, description: "Engagements et informations d’accessibilité du site 3M TRAVEL AGENCY : ce qui est déjà en place et comment signaler une difficulté.", heading: "Accessibilité", lead: "Nous cherchons à rendre le site utilisable par le plus grand nombre ; signalez-nous toute difficulté rencontrée." },
  "/en/accessibilite": { title: `Accessibility | ${SITE}`, description: "Accessibility commitments of the 3M TRAVEL AGENCY website: what is already in place and how to report a difficulty.", heading: "Accessibility & comfort", lead: "We aim to make the website usable by as many people as possible; tell us about any difficulty you meet." },
  "/faq": { title: `Questions fréquentes | ${SITE}`, description: "Évaluation gratuite, frais et paiement, documents, délais, sécurité, visas et e-Visa : les réponses de 3M TRAVEL AGENCY aux questions les plus posées.", heading: "Questions fréquentes", lead: "Des réponses claires avant de lancer votre projet de mobilité internationale, sans promesse de résultat : les décisions appartiennent aux autorités, écoles et employeurs." },
  "/verifier-document": { title: `Vérifier un reçu ou un protocole | ${SITE}`, description: "Contrôlez qu’un reçu ou un protocole d’accord a bien été émis par 3M TRAVEL AGENCY grâce au code imprimé sur le document.", heading: "Vérifier un reçu ou un protocole", lead: "Chaque reçu et chaque protocole d’accord émis par l’agence porte un code et un QR code : saisissez le code pour contrôler l’authenticité du document." },
  "/recruter-des-talents-africains": { title: `Recruter des talents africains | ${SITE}`, description: "Déposez un besoin de recrutement : présélection, vérification et profils anonymisés de candidats africains, avec leur accord et sans frais pour eux.", heading: "Recruter des talents africains", lead: "Déposez votre besoin : nous présélectionnons, vérifions, puis présentons des profils anonymisés avec l’accord de chaque candidat." },
  "/en/hire-african-talent": { title: `Hire African talent | ${SITE}`, description: "Submit a hiring need: shortlisting, verification and anonymised profiles of African candidates, with each candidate’s agreement and no fee to the candidate.", heading: "Hire African talent", lead: "Submit your hiring need: we shortlist, verify, then present anonymised profiles with each candidate’s agreement." },
  "/application": { title: `Application mobile 3M Travel Agency | ${SITE}`, description: "Téléchargez l’application 3M TRAVEL AGENCY : suivi de dossier, documents en photo et alertes. Android (téléchargement direct) et iPhone (écran d’accueil).", heading: "L’application 3M Travel Agency", lead: "Suivez votre dossier, déposez vos documents en photo et recevez une alerte à chaque étape : même compte et même dossier que sur le site.", keywords: ["application 3M Travel Agency", "application mobile agence visa", "télécharger application Android", "application iPhone agence"] },
  "/partenaires-verifies": { title: `Partenaires vérifiés | ${SITE}`, description: "Annuaire des partenaires ayant donné leur accord écrit : en cours de constitution.", heading: "Partenaires vérifiés", lead: "Annuaire en cours de constitution : seuls les partenaires ayant donné leur accord écrit y figureront.", noindex: true },
  "/pre-evaluation": { title: `Pré-évaluation en 3 questions | ${SITE}`, description: "Trois questions, sans compte : destination, projet et situation. Des pistes à examiner, à confirmer avec un conseiller, sans promesse de résultat.", heading: "Pré-évaluation en 3 questions", lead: "Répondez à trois questions pour voir des pistes à examiner. Rien n’est enregistré ni envoyé ; aucune promesse de visa, d’emploi, d’admission ou de délai." },
  "/alerte-arnaque": { title: `Alerte arnaque : nos seuls canaux officiels | ${SITE}`, description: "Les seuls canaux officiels de 3M TRAVEL AGENCY, comment vérifier un message suspect et comment signaler une tentative d’arnaque.", heading: "Alerte arnaque : nos seuls canaux officiels", lead: "Des personnes peuvent usurper le nom d’une agence : voici comment reconnaître nos vrais canaux et signaler une tentative." },
  "/verifier-une-agence": { title: `Vérifier une agence avant de payer | ${SITE}`, description: "Signes d’une offre frauduleuse, vérifications à faire avant de payer une agence de visa, d’études ou d’emploi, et engagements de 3M TRAVEL AGENCY.", heading: "Vérifier une agence avant de payer", lead: "Une promesse de visa, d’emploi ou d’admission « assuré » est le signe le plus courant d’une escroquerie : voici comment vérifier avant de payer." },
  "/outils/liste-de-pieces": { title: `Liste des pièces à préparer pour un visa | ${SITE}`, description: "Choisissez un pays et un projet (travail, études, visiteur) : la liste des pièces à préparer, à cocher et à copier, gratuite et sans compte.", heading: "Liste des pièces à préparer", lead: "Outil gratuit : la liste générale des pièces par pays et par projet, à cocher sur votre appareil, sans compte.", keywords: ["liste des pièces visa", "documents visa", "checklist visa", "pièces à fournir visa", "dossier visa"] },
  "/outils/budget-mobilite": { title: `Simulateur de budget de mobilité | ${SITE}`, description: "Estimez le budget de votre mobilité avec vos propres montants : visa, dossier, billet, logement, frais de vie, fonds à justifier. Gratuit, sans compte.", heading: "Simulateur de budget de mobilité", lead: "Outil gratuit : vous saisissez vos montants, le total se calcule devise par devise sur votre appareil, et vous pouvez l'imprimer.", keywords: ["budget mobilité internationale", "combien coûte un visa", "budget études à l'étranger", "fonds à justifier visa", "simulateur budget expatriation"] },
  "/quoi-de-neuf": { title: `Quoi de neuf : changements de règles | ${SITE}`, description: "Les derniers changements de règles, de procédures et de contenu relevés par 3M TRAVEL AGENCY, avec leur date et la page concernée.", heading: "Quoi de neuf", lead: "Les changements de règles et de contenu relevés par notre équipe, avec leur date. Vérifiez toujours auprès de l'autorité concernée.", keywords: ["changement règles visa", "actualités visa", "mises à jour procédures immigration"] },
  "/outils/parcours-mobilite": { title: `Quel parcours de mobilité pour mon projet ? | ${SITE}`, description: "Cinq questions pour trouver la voie adaptée à votre projet (travail, études, séjour, famille), les points à surveiller, par où commencer. Gratuit, sans compte.", heading: "Quel parcours pour mon projet ?", lead: "Outil gratuit : cinq questions, la famille de parcours adaptée, les points d'attention et les premières étapes, sans compte.", keywords: ["quel visa choisir", "parcours de mobilité internationale", "visa travail ou études", "orientation visa", "mobilité internationale"] },
  "/en/outils/liste-de-pieces": { title: `Document checklist for a visa | ${SITE}`, description: "Choose a country and a project (work, studies, visitor): the documents to prepare, to tick and to copy, free and without an account.", heading: "Documents to prepare", lead: "Free tool: the general document list by country and project, to tick on your device, without an account." },
  "/en/outils/budget-mobilite": { title: `Mobility budget simulator | ${SITE}`, description: "Estimate your mobility budget with your own amounts: visa, file, ticket, housing, living costs, funds to document. Free, without an account.", heading: "Mobility budget simulator", lead: "Free tool: you enter your amounts, the total is calculated currency by currency on your device, and you can print it." },
  "/en/outils/parcours-mobilite": { title: `Which mobility pathway fits my project? | ${SITE}`, description: "Five questions to find the route that fits your project (work, studies, stay, family), points to watch, and where to start. Free, without an account.", heading: "Which pathway fits my project?", lead: "Free tool: five questions, the matching family of routes, points to watch and first steps, without an account." },
  "/en/canada/crs": { title: `Canada CRS calculator | ${SITE}`, description: "Calculate your indicative Comprehensive Ranking System score for Express Entry, with the four language skills and IRCC official pointers.", heading: "Canada CRS calculator", lead: "Enter your profile and language results to get an indicative CRS estimate. The official result depends on IRCC and your Express Entry profile." },
  "/en/afrique-centrale": { title: `Mobility from Central Africa | ${SITE}`, description: "Studies, work, travel and visas from Cameroon, Gabon, Congo, the DRC and Chad: free assessment, file followed remotely, fees in FCFA.", heading: "Your international mobility, from Central Africa", lead: "Free assessment, file prepared document by document, remote follow-up and clear fees in FCFA. Offices in Yaoundé and Ottawa. No result is guaranteed." },
  "/en/application": { title: `3M Travel Agency mobile app | ${SITE}`, description: "Download the 3M TRAVEL AGENCY app: file tracking, document photos and alerts. Android (direct download) and iPhone (home screen).", heading: "The 3M Travel Agency app", lead: "Track your file, upload documents by photo and get an alert at each step: same account and same file as on the website." },
  "/en/etudes": { title: `International study visa | ${SITE}`, description: "Documented support for international study projects and the related files. Admission and consular decisions belong to institutions and authorities.", heading: "International study project", lead: "Admission and consular decisions belong exclusively to the institutions and competent authorities." },
  "/en/travail": { title: `Work visa & professional mobility | ${SITE}`, description: "Africa to Canada, Europe and the Gulf: assessment, employer file and work-authorisation preparation, with no promise of a job or visa.", heading: "International work project", lead: "Employment and visa decisions belong exclusively to employers and the competent authorities." },
  "/en/services": { title: `All our services | ${SITE}`, description: "Studies, work, immigration, visas, tickets, insurance, national ID, passport and e-Visa: 3M TRAVEL AGENCY international services from Yaoundé and Ottawa.", heading: "All 3M TRAVEL AGENCY services", lead: "International mobility, travel and administrative procedures: one contact structures your file. Decisions belong to authorities and providers; 3M prepares and follows without guaranteeing an outcome." },
  "/en/evisas": { title: `e-Visa services | ${SITE}`, description: "Preparation and follow-up of e-Visa applications with a secure document circuit. Issuance remains with the competent authority.", heading: "e-Visa services", lead: "Issuance is decided by the competent authority; documents are handled with traceability." },
  "/universites-partenaires": { title: `Universités partenaires et admission | ${SITE}`, description: "Admission accompagnée dans une université partenaire : pièces vérifiées par 3M, dossier déposé, suivi jusqu'au visa. Universités : devenez partenaire.", keywords: ["admission université étranger", "études à l'étranger Cameroun", "université partenaire", "demande d'admission", "recruit students Central Africa", SITE], heading: "Votre admission dans une université partenaire", lead: "Choisissez un établissement, un programme et une rentrée : 3M vérifie vos pièces, dépose un dossier complet et vous suit jusqu'au visa études. L'admission reste décidée par l'établissement." },
  "/en/partner-universities": { title: UNIVERSITY_PAGE_SEO.en.title, description: UNIVERSITY_PAGE_SEO.en.description, keywords: ["international student recruitment Africa", "recruit students Cameroon", "university partnership Central Africa", "verified student applications", "non-EU student recruitment", SITE], heading: "Your admission to a partner university, supported end to end", lead: "Universities and schools worldwide: 3M TRAVEL AGENCY presents your programmes to non-EU candidates from Central Africa and forwards complete, document-checked application files. Admission is always decided by the institution." },
  [PROOFS_PAGE_PATHS.fr]: { title: PROOFS_PAGE_SEO.fr.title, description: PROOFS_PAGE_SEO.fr.description, keywords: ["visas obtenus", "preuves visas", "agence visa Yaoundé", "visa Canada Cameroun", "visa Schengen Cameroun", "visa Chine", "visa Russie", SITE], heading: PROOFS_PAGE_SEO.fr.heading, lead: PROOFS_PAGE_SEO.fr.lead },
  [PROOFS_PAGE_PATHS.en]: { title: PROOFS_PAGE_SEO.en.title, description: PROOFS_PAGE_SEO.en.description, keywords: ["visas obtained", "visa agency Cameroon", "Canada visa Cameroon", "Schengen visa Cameroon", "3M GROUP SARL", SITE], heading: PROOFS_PAGE_SEO.en.heading, lead: PROOFS_PAGE_SEO.en.lead },
  [TRUST_PAGE_PATHS.fr]: { title: TRUST_PAGE_SEO.fr.title, description: TRUST_PAGE_SEO.fr.description, keywords: ["agence fiable Cameroun", "vérifier agence de voyage", "RCCM 3M GROUP SARL", "preuves", "témoignages", SITE], heading: TRUST_PAGE_SEO.fr.heading, lead: TRUST_PAGE_SEO.fr.lead },
  [TRUST_PAGE_PATHS.en]: { title: TRUST_PAGE_SEO.en.title, description: TRUST_PAGE_SEO.en.description, keywords: ["verify recruitment agency Cameroon", "trusted mobility partner Africa", "candidate verification", "3M GROUP SARL", SITE], heading: TRUST_PAGE_SEO.en.heading, lead: TRUST_PAGE_SEO.en.lead },
  [EN_FREE_ASSESSMENT_PATH]: { title: EN_FREE_ASSESSMENT_SEO.title, description: EN_FREE_ASSESSMENT_SEO.description, keywords: ["free visa assessment", "work abroad assessment", "study abroad assessment Cameroon", SITE], heading: EN_FREE_ASSESSMENT_SEO.heading, lead: EN_FREE_ASSESSMENT_SEO.lead },
  "/offres-emploi": { title: `Offres d'emploi à l'international | ${SITE}`, description: "Postes vérifiés par 3M TRAVEL AGENCY en Europe et au Canada pour les candidats d'Afrique. Candidature directe et gratuite, sans création de compte.", keywords: ["offres d'emploi Europe", "emploi Canada Cameroun", "travailler au Luxembourg", "recrutement international Afrique", SITE], heading: "Postes à pourvoir à l'international", lead: "Des postes vérifiés auprès des employeurs et agences de placement. Candidature directe et gratuite, sans création de compte : un conseiller l'examine et vous recontacte." },
  "/pays": { title: `Guides visa par pays | ${SITE}`, description: "Pour chaque pays : étapes du visa travail, études ou visiteur, pièces à préparer, délais et frais, avec la date de vérification.", heading: "Guides visa par pays", lead: "Chaque guide est publié après vérification complète de son contenu, avec la date de vérification." },
  "/ressources": { title: `Bibliothèque de ressources | ${SITE}`, description: "Guides PDF par pays pour le travail, les études et la visite — pages destinations premium et fiches 3M TRAVEL AGENCY.", heading: "Guides par destination", lead: "Choisissez un pays pour consulter tous les guides PDF associés, avec images premium et renvoi vers les sources officielles." },
  "/guide-procedures": { title: `Guide des procédures | ${SITE}`, description: "Bibliothèque PDF des procédures 3M TRAVEL AGENCY : travail, études, visiteur, avec renvoi vers les portails officiels (IRCC, ADEM, France-Visas…).", heading: "Bibliothèque PDF des procédures de mobilité", lead: "Chaque guide publié est rattaché à sa fiche procédure et aux sources officielles à vérifier avant toute démarche." },
  "/3m-solutions": { title: "3M Solutions | 3M TRAVEL AGENCY", description: "Services numériques et accompagnement documentaire de 3M TRAVEL AGENCY : web, formation, réseaux et sécurité.", heading: "3M Solutions", lead: "Découvrez les services numériques et soumettez une demande détaillée à l’équipe." },
  "/partenaires": { title: PARTNERS_SEO.fr.title, description: PARTNERS_SEO.fr.description, keywords: ["partenaires B2B", "recrutement Afrique", "agences de placement", "employeurs internationaux", "vérification des profils", "mobilité internationale", "3M TRAVEL AGENCY"], heading: PARTNERS_HERO.fr.title, lead: PARTNERS_HERO.fr.lead },
  "/en/partners": { title: PARTNERS_SEO.en.title, description: PARTNERS_SEO.en.description, keywords: ["recruit African talent", "placement agencies", "international employers", "candidate verification", "international mobility", "3M TRAVEL AGENCY"], heading: PARTNERS_HERO.en.title, lead: PARTNERS_HERO.en.lead },
  "/agences-placement": { title: `Agences de placement | ${SITE}`, description: "Portail B2B pour agences de placement partenaires : candidats éligibles, profils anonymisés, accès après vérification humaine.", keywords: ["agences de placement", "partenaires recrutement", "candidats éligibles", "3M TRAVEL AGENCY"], heading: "Espace agences de placement", lead: "Demandez un accès vérifié pour sélectionner des candidats éligibles issus de l’évaluation 3M." },
  "/employeurs": { title: `Employeurs internationaux | ${SITE}`, description: "Portail B2B pour employeurs en Europe, Amériques et Asie : identification à l’inscription, profils anonymisés, consentement candidat, suivi 3M après sélection.", keywords: ["employeurs internationaux", "recrutement mobilité", "profils anonymisés", "3M TRAVEL AGENCY"], heading: "Espace employeurs internationaux", lead: "Identifiez votre organisation, puis connectez-vous après vérification 3M. Aucun accès automatique." },
  "/plan-du-site": { title: `Plan du site | ${SITE}`, description: "Accédez aux principales pages, procédures, ressources et informations de 3M TRAVEL AGENCY.", heading: "Plan du site", lead: "Trouvez rapidement les pages utiles à votre démarche de mobilité internationale." },
  "/sources-officielles": { title: `Sources officielles | ${SITE}`, description: "Liens institutionnels par destination pour préparer une démarche de mobilité internationale.", heading: "Sources officielles par destination", lead: "Les informations institutionnelles constituent la référence pour les exigences, délais et décisions applicables." },
  "/etat-du-service": { title: `État du service | ${SITE}`, description: "Consultez l’état public des services et les informations de maintenance de 3M TRAVEL AGENCY.", heading: "État du service", lead: "Retrouvez ici les informations publiques sur la disponibilité des services et les maintenances annoncées." },
  "/document-upload": { title: `Dépôt de documents | ${SITE}`, description: "Espace sécurisé de dépôt de documents pour les candidats connectés.", heading: "Dépôt de documents", lead: "Connectez-vous pour déposer ou consulter vos documents. Cette page n’est pas indexée.", noindex: true },
  "/supprimer-mon-compte": { title: `Supprimer mon compte et mes données | ${SITE}`, description: "Demandez la suppression de votre compte 3M TRAVEL AGENCY et des données associées, sans connexion. Un conseiller vérifie votre identité avant toute suppression.", heading: "Supprimer mon compte et mes données", lead: "Faites votre demande avec l’adresse e-mail de votre compte. Un conseiller vérifie votre identité et vous répond sous 7 jours ouvrés. Cette page n’est pas indexée.", noindex: true },
  "/suivi-vol": { title: `Suivre ma réservation de vol | ${SITE}`, description: "Suivez votre demande de réservation de vol avec votre référence et votre e-mail, sans compte.", heading: "Suivre ma réservation de vol", lead: "Entrez la référence reçue par e-mail et l’adresse e-mail de votre demande. Cette page n’est pas indexée.", noindex: true },
  "/mes-vols-favoris": { title: `Mes vols favoris | ${SITE}`, description: "Espace privé de gestion des vols favoris.", heading: "Mes vols favoris", lead: "Connectez-vous pour consulter vos itinéraires enregistrés. Cette page n’est pas indexée.", noindex: true },
  "/flights": { title: `Billets d'avion internationaux | ${SITE}`, description: "Billets d'avion internationaux et réservation avec 3M TRAVEL AGENCY. Visas, assurance et hôtels au même endroit. Tarifs confirmés avant paiement.", keywords: ["billets d'avion internationaux", "réservation de vol", "3M TRAVEL AGENCY", "agence de voyage", "mobilité internationale"], heading: "Billets d'avion internationaux avec 3M TRAVEL AGENCY", lead: "Comparez les vols internationaux, réservez avec un conseiller, puis complétez visas, assurance et hébergement. Disponibilités et tarifs confirmés avant toute réservation ou paiement." },
  "/login": { title: `Connexion | ${SITE}`, description: "Connexion à l’espace candidat 3M TRAVEL AGENCY. Agences et employeurs : utilisez les liens vers votre portail dédié.", heading: "Connexion", lead: "Espace candidat ci-dessous. Agences et employeurs : ouvrez votre portail depuis les liens proposés. Cette page n’est pas indexée.", noindex: true },
  "/register": { title: `Inscription | ${SITE}`, description: "Création sécurisée d’un espace client 3M TRAVEL AGENCY.", heading: "Créer mon espace client", lead: "Créez votre espace pour suivre vos démarches et communiquer avec l’agence. Cette page n’est pas indexée.", noindex: true },
  "/signup": { title: `Inscription | ${SITE}`, description: "Création sécurisée d’un espace client 3M TRAVEL AGENCY.", heading: "Créer mon espace client", lead: "Créez votre espace pour suivre vos démarches et communiquer avec l’agence. Cette page n’est pas indexée.", noindex: true },
  "/evaluation": { title: `Évaluation de profil | ${SITE}`, description: "Formulaire sécurisé d’évaluation préalable pour préparer votre projet de mobilité internationale.", heading: "Évaluation préalable de votre projet", lead: "Connectez-vous pour compléter votre évaluation. L’analyse aide à préparer le dossier ; aucune décision de visa, d’emploi ou d’admission n’est automatique.", noindex: true },
  "/confirm-email": { title: `Activer mon compte | ${SITE}`, description: "Page sécurisée d’activation du compte candidat.", heading: "Activer mon compte", lead: "Utilisez le lien sécurisé reçu par e-mail. Cette page n’est pas indexée.", noindex: true },
  "/verify-email-link": { title: `Activer mon compte | ${SITE}`, description: "Page sécurisée de confirmation de l’adresse e-mail du candidat.", heading: "Confirmer mon adresse e-mail", lead: "Utilisez le lien sécurisé reçu par e-mail. Cette page n’est pas indexée.", noindex: true },
  "/verify-email": { title: `Vérifier mon adresse e-mail | ${SITE}`, description: "Page sécurisée de vérification de l’adresse e-mail du candidat.", heading: "Vérifier mon adresse e-mail", lead: "Cette page n’est pas indexée.", noindex: true },
  "/verify-email-sent": { title: `Lien d’activation envoyé | ${SITE}`, description: "Confirmation de l’envoi du lien d’activation du compte candidat.", heading: "Consultez votre e-mail", lead: "Cette page n’est pas indexée.", noindex: true },
  "/verify-application-email": { title: `Confirmer mon dossier | ${SITE}`, description: "Page sécurisée de confirmation d’accès au dossier candidat.", heading: "Confirmer mon dossier", lead: "Cette page n’est pas indexée.", noindex: true },
  "/mon-espace": { title: `Mon espace | ${SITE}`, description: "Espace privé de suivi des démarches et communications.", heading: "Mon espace client", lead: "Connectez-vous pour consulter votre espace personnel. Cette page n’est pas indexée.", noindex: true },
  "/mon-dossier": { title: `Mon dossier | ${SITE}`, description: "Espace privé de suivi du dossier client.", heading: "Mon dossier", lead: "Connectez-vous pour suivre votre dossier. Cette page n’est pas indexée.", noindex: true },
  "/confirm-email-change": { title: `Confirmer mon adresse e-mail | ${SITE}`, description: "Page sécurisée de confirmation du changement d’adresse e-mail.", heading: "Confirmer le changement d’adresse", lead: "Cette page sécurisée n’est pas indexée.", noindex: true },
  "/assistance-acces": { title: `Assistance accès | ${SITE}`, description: "Demande d’assistance sécurisée pour la récupération d’accès à un espace client.", heading: "Assistance pour récupérer l’accès", lead: "Cette page de récupération nécessite une vérification humaine et n’est pas indexée.", noindex: true },
  "/parcours": { title: `Comment ça marche | ${SITE}`, description: "Découvrez les étapes du parcours d’accompagnement 3M TRAVEL AGENCY, de l’évaluation initiale à l’obtention de votre visa.", keywords: ["comment ça marche", "parcours visa", "étapes dossier", "accompagnement mobilité", "3M TRAVEL AGENCY"], heading: "Votre parcours d’accompagnement", lead: "De l’évaluation initiale à la constitution du dossier : découvrez comment 3M TRAVEL AGENCY vous accompagne à chaque étape." },
  "/how-it-works": { title: `Comment ça marche : les étapes | ${SITE}`, description: "Évaluation, dossier, pièces, partenaires autorisés et suivi dans l’espace client : le parcours 3M TRAVEL AGENCY, de Yaoundé et Ottawa vers le monde.", keywords: ["comment ça marche", "étapes du dossier", "processus visa", "mobilité internationale", "3M TRAVEL AGENCY"], heading: "Comment ça marche ?", lead: "Évaluation, dossier documenté, espace client et canaux autorisés — sans promesse de visa, d’emploi ou d’admission." },
  "/fiches": { title: `Fiches pays et démarches | ${SITE}`, description: "Consultez les fiches pratiques par destination pour préparer votre dossier de mobilité internationale.", keywords: ["fiches pays", "fiches visa", "démarches immigration", "destinations mobilité", "3M TRAVEL AGENCY"], heading: "Fiches pratiques par destination", lead: "Retrouvez les informations essentielles pour chaque destination : étapes, documents, contacts consulaires et sources officielles." },
  "/destinations": { title: `Destinations d’accompagnement | ${SITE}`, description: "Explorez les destinations de mobilité internationale accompagnées par 3M TRAVEL AGENCY depuis Yaoundé.", keywords: ["destinations visa", "pays immigration", "mobilité internationale", "études travail étranger", "3M TRAVEL AGENCY"], heading: "Destinations de mobilité internationale", lead: "Choisissez votre destination et consultez les procédures, les sources officielles et les repères d’accompagnement disponibles." },
  "/evisa": { title: `Annuaire e-Visa | ${SITE}`, description: "Accédez à l’annuaire complet des procédures e-Visa par destination avec 3M TRAVEL AGENCY.", keywords: ["e-visa", "visa électronique", "demande evisa", "visa en ligne", "3M TRAVEL AGENCY"], heading: "Services e-Visa", lead: "Consultez les procédures e-Visa disponibles, les conditions d’éligibilité et les étapes de demande vérifiées par l’agence." },
  "/conformite-documents": { title: `Conformité de documents | ${SITE}`, description: "Vérifiez la conformité de vos documents avant de constituer votre dossier de mobilité internationale.", keywords: ["conformité documents", "vérification pièces", "contrôle dossier", "documents visa", "3M TRAVEL AGENCY"], heading: "Vérification de la conformité de vos documents", lead: "Assurez-vous que vos pièces sont conformes aux exigences de la destination avant de soumettre votre dossier." },
  // Guides formation et travail qualifié rendus par App.tsx sans fiche procédure équivalente.
  "/procedures/allemagne-formation": { title: `Allemagne : formation et visa | ${SITE}`, description: "Cours de langue intensif ou Ausbildung en Allemagne : conditions, étapes du visa et documents à prévoir, avec un accompagnement depuis Yaoundé.", keywords: ["visa Allemagne", "Ausbildung Allemagne", "cours de langue Allemagne", "formation professionnelle", "3M TRAVEL AGENCY"], heading: "Formation professionnelle en Allemagne", lead: "Repères sur le cours de langue intensif et l’Ausbildung : conditions, étapes du visa et documents à confirmer auprès des autorités compétentes, sans promesse de résultat." },
  "/procedures/autriche-formation": { title: `Autriche : apprentissage et visa | ${SITE}`, description: "Apprentissage (Lehre) et Red-White-Red Card en Autriche : conditions, étapes du visa et documents à prévoir, avec un accompagnement depuis Yaoundé.", keywords: ["visa Autriche", "apprentissage Autriche", "Lehre Autriche", "Red-White-Red Card", "3M TRAVEL AGENCY"], heading: "Apprentissage en Autriche", lead: "Repères sur la Lehre et les dispositifs d’accès des ressortissants de pays tiers ; les conditions applicables sont à confirmer auprès des autorités compétentes." },
  "/procedures/suisse-formation": { title: `Suisse : apprentissage et visa | ${SITE}`, description: "Formation professionnelle initiale en Suisse : conditions d’engagement, étapes du visa et documents à prévoir, avec un accompagnement depuis Yaoundé.", keywords: ["visa Suisse", "apprentissage Suisse", "formation professionnelle Suisse", "permis de travail Suisse", "3M TRAVEL AGENCY"], heading: "Apprentissage en Suisse", lead: "Repères sur la formation professionnelle initiale et l’engagement d’apprentis étrangers ; chaque canton et chaque employeur reste décisionnaire." },
  "/procedures/emirats": { title: `Émirats Arabes Unis : visa de travail | ${SITE}`, description: "Employment Visa ou Golden Visa aux Émirats Arabes Unis : dispositifs, secteurs porteurs et étapes à confirmer, avec un accompagnement depuis Yaoundé.", keywords: ["visa Émirats Arabes Unis", "travail Dubaï", "Employment Visa", "Golden Visa", "3M TRAVEL AGENCY"], heading: "Travailler aux Émirats Arabes Unis", lead: "Repères sur l’Employment Visa et le Golden Visa ; seuils, délais et conditions sont à confirmer auprès des autorités émiraties avant toute démarche." },
  "/procedures/arabie-saoudite": { title: `Arabie Saoudite : visa de travail | ${SITE}`, description: "Visa de travail sponsorisé en Arabie Saoudite : secteurs concernés, étapes et points de vigilance contractuels, avec un accompagnement depuis Yaoundé.", keywords: ["visa Arabie Saoudite", "travail Arabie Saoudite", "visa sponsorisé", "Vision 2030", "3M TRAVEL AGENCY"], heading: "Travailler en Arabie Saoudite", lead: "Repères sur le visa de travail sponsorisé par l’employeur ; vérifiez attentivement les conditions contractuelles avant toute signature." },
  "/procedures/coree-du-sud": { title: `Corée du Sud : visa de travail E-9 | ${SITE}`, description: "Programme EPS et visa E-9 en Corée du Sud : test de coréen, conditions d’accès et étapes à vérifier avant tout engagement, depuis Yaoundé.", keywords: ["visa Corée du Sud", "visa E-9", "programme EPS", "test EPS-TOPIK", "3M TRAVEL AGENCY"], heading: "Travailler en Corée du Sud", lead: "Repères sur le programme EPS et le visa E-9 ; l’éligibilité dépend d’un accord bilatéral à vérifier au cas par cas avant tout engagement." },
  "/procedures/japon": { title: `Japon : stage technique et visa | ${SITE}`, description: "Programme de stagiaires techniques (TITP) et visas de spécialistes au Japon : secteurs, étapes et vigilance sur les organismes agréés.", keywords: ["visa Japon", "stage technique Japon", "TITP", "travail Japon", "3M TRAVEL AGENCY"], heading: "Travailler au Japon", lead: "Repères sur le programme de stagiaires techniques et les visas de spécialistes ; ne traitez qu’avec des organismes agréés et vérifiés." },
  // Parcours personnels, transactionnels ou doublons d’une page de référence : servis en 200 non indexable.
  "/complete-profile": privateShell("Compléter mon profil", "Renseignez les informations manquantes de votre profil pour finaliser votre espace client 3M TRAVEL AGENCY."),
  "/partenariat": { title: `Devenir partenaire | ${SITE}`, description: "Partenariat pour agences de voyage et particuliers : candidature en ligne, protocole d’accord signé, commission fixée par écrit sur paiements encaissés.", keywords: ["partenariat agence de voyage", "apporteur d’affaires visa", "protocole d’accord de partenariat", "commission partenaire", "3M TRAVEL AGENCY"], heading: "Devenez partenaire de 3M TRAVEL AGENCY", lead: "Agence de voyage ou particulier : orientez des clients vers un accompagnement visa et mobilité sérieux, dans un cadre écrit. Le protocole d’accord précise vos conditions avant toute signature ; la commission n’est due que sur des paiements réellement encaissés et confirmés, et aucun résultat (visa, emploi, décision) n’est jamais promis." },
  "/partenariat/espace": privateShell("Mon espace partenaire", "Espace personnel d’un partenaire de 3M TRAVEL AGENCY : code, conditions, suivi des clients orientés et relevé de commissions, accessible par un lien privé."),
  "/partenariat/dossiers": privateShell("Mes dossiers confiés à 3M", "Espace privé d’une agence partenaire de 3M TRAVEL AGENCY : dossiers visa confiés, documents remis et factures, accessible par un lien personnel."),
  "/universites-partenaires/suivi": privateShell("Suivi partenaire — établissement", "Espace de suivi d’un établissement partenaire de 3M TRAVEL AGENCY : demande de partenariat et candidatures déposées, accessible par un lien privé."),
  "/partenariat/signature": privateShell("Signer mon protocole de partenariat", "Lecture et signature en ligne du protocole d’accord de partenariat à partir d’un lien personnel de durée limitée."),
  "/conventions/signature": privateShell("Signer une convention de partenariat", "Lecture et signature en ligne d’une convention de partenariat avec 3M à partir d’un lien personnel de durée limitée."),
  "/partenaires/activation": privateShell("Activer mon accès partenaire", "Activation d’un accès partenaire à partir d’un lien d’invitation personnel, à usage unique et de durée limitée."),
  "/forgot-password": privateShell("Mot de passe oublié", "Demandez un lien sécurisé pour réinitialiser le mot de passe de votre espace client 3M TRAVEL AGENCY."),
  "/reset-password": privateShell("Nouveau mot de passe", "Définissez un nouveau mot de passe grâce au lien sécurisé reçu par e-mail pour retrouver l’accès à votre espace client."),
  "/changer-mot-de-passe": privateShell("Choisir votre mot de passe", "Choisissez votre propre mot de passe après la connexion avec le mot de passe provisoire donné par l’agence."),
  "/payment/method-selection": privateShell("Choisir un mode de paiement", "Sélectionnez le mode de règlement d’un dossier 3M TRAVEL AGENCY depuis votre espace client."),
  "/payment/agency-confirmation": privateShell("Paiement en agence", "Confirmation d’une demande de paiement en agence pour un dossier 3M TRAVEL AGENCY."),
  "/payment-success": privateShell("Retour de paiement", "Page de retour après un paiement en ligne ; le statut définitif du règlement est confirmé par l’agence."),
  "/payment/error": privateShell("Paiement non abouti", "Page de retour après un paiement interrompu ou refusé, avec les options pour réessayer ou contacter l’agence."),
  "/payment-failed": privateShell("Paiement non abouti", "Page de retour après un paiement interrompu ou refusé, avec les options pour réessayer ou contacter l’agence."),
  "/dossier-confirmation": privateShell("Confirmation de dossier", "Confirmation de la réception de votre dossier par 3M TRAVEL AGENCY et prochaines étapes."),
  "/open-dossier": privateShell("Ouvrir un dossier", "Ouverture sécurisée d’un dossier depuis votre espace client 3M TRAVEL AGENCY."),
  "/submit-documents": privateShell("Dépôt de vos documents", "Dépôt sécurisé des pièces de votre dossier depuis votre espace client 3M TRAVEL AGENCY."),
  "/evaluation-result": privateShell("Résultat de votre évaluation", "Liste des documents à prévoir issue de votre évaluation préalable, à confirmer avec l’agence."),
  "/evisas/request": privateShell("Demande d’e-Visa", "Formulaire sécurisé de demande d’e-Visa avec validation du dossier par l’équipe 3M TRAVEL AGENCY."),
  "/procedures/comparaison": {
    title: `Comparateur de corridors | ${SITE}`,
    description: "Comparez des corridors Afrique → Canada, Europe et Golfe selon votre profil. Scores indicatifs enregistrés sur votre appareil.",
    keywords: ["comparateur de corridors", "mobilité internationale", "Canada", "Europe", "Golfe"],
    heading: "Comparateur de corridors",
    lead: "Choisissez un pack prêt à comparer ou vos favoris. Les scores restent indicatifs — sans promesse d’admission, d’emploi ou de visa.",
  },
  "/assurance-inscription": privateShell("Inscription assurance voyage", "Accès alternatif au formulaire d’assurance voyage, dont la page de référence est /assurance.", "Accès alternatif à une page existante ; cette adresse n’est pas indexée."),
};

const esc = (value: string) => value.replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char] ?? char);

/** Poste publié lu dans l'adresse /offres-emploi/<référence>-<titre> (instantané des offres ouvertes). */
const jobOfferForPath = (path: string): PublicJobOffer | undefined => {
  const match = path.match(/^\/offres-emploi\/([^/]+)$/);
  if (!match) return undefined;
  const reference = referenceFromJobOfferSlug(match[1]);
  return reference ? getPublicJobOffer(reference) : undefined;
};

const jobOfferMetaForPath = (path: string): PublicMeta | undefined => {
  const offer = jobOfferForPath(path);
  if (!offer) return undefined;
  return {
    title: clampSeoTitle(jobOfferSeoTitle(offer)),
    description: clampSeoDescription(jobOfferSeoDescription(offer)),
    keywords: [offer.title, `emploi ${offer.countryName}`, `travailler ${offer.countryName}`, offer.contractLabel, SITE],
    heading: offer.title,
    lead: `${offer.contractLabel} à ${jobOfferLocationLabel(offer)} chez ${offer.employer}. ${offer.visaLabel}. Candidature directe et gratuite, sans création de compte.`,
  };
};

const jobOfferCardHtml = (offer: PublicJobOffer) => `<li><a href="${esc(offer.path)}">${esc(offer.title)}</a> — ${esc(offer.contractLabel)}, ${esc(jobOfferLocationLabel(offer))}${offer.salaryLabel ? ` — ${esc(offer.salaryLabel)}` : ""}</li>`;

const jobOfferBodyHtml = (offer: PublicJobOffer) => {
  const languages = offer.languages.map((item) => `${item.lang} ${item.level}`).join(", ");
  const facts = [
    ["Lieu", jobOfferLocationLabel(offer)],
    ["Contrat", `${offer.contractLabel}${offer.contractMonths ? ` (${offer.contractMonths} mois)` : ""}`],
    ["Visa", offer.visaLabel],
    ["Salaire", offer.salaryLabel],
    ["Langues", languages || null],
    ["Expérience", offer.experienceMinYears ? `${offer.experienceMinYears} an(s) au moins` : null],
    ["Date limite", offer.applicationDeadline],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  return `<article aria-label="Offre d'emploi ${esc(offer.reference)}"><dl>${facts.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl><h2>Description du poste</h2><p>${esc(offer.description)}</p>${offer.requirements ? `<h2>Profil recherché</h2><p>${esc(offer.requirements)}</p>` : ""}${offer.benefits ? `<h2>Avantages</h2><p>${esc(offer.benefits)}</p>` : ""}<h2>Postuler sans compte</h2><p>Candidature directe et gratuite : nom, WhatsApp, métier, expérience et CV si vous l'avez. Un conseiller 3M examine votre profil et vous recontacte. Aucun frais ne peut vous être demandé pour obtenir ce poste.</p><p>Référence ${esc(offer.reference)} · <a href="${PUBLIC_JOB_OFFERS_PATH}">Toutes les offres</a> · <a href="/?project=travail#evaluation-multi">Faire évaluer mon profil</a></p></article>`;
};
const publicPath = (url: string) => {
  const raw = url.split("?")[0] || "/";
  return raw === "/" ? "/" : raw.replace(/\/+$/, "");
};
/**
 * Guides par pays : seules les fiches PUBLIÉES (donc sourcées et relues) sont indexables. Un pays du catalogue sans fiche
 * publiée répond 200 avec « guide en cours de vérification » et noindex ; un nom qui n'est pas un pays reste « introuvable ».
 */
const guideSlugFromPath = (path: string) => {
  const match = path.match(/^\/pays\/([^/]+)$/);
  if (!match) return null;
  try { return decodeURIComponent(match[1]); } catch { return null; }
};

const guideDateLabel = (value: string | null) => (value ? new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : null);

const guideMetaForPath = (path: string): PublicMeta | undefined => {
  const slug = guideSlugFromPath(path);
  if (!slug) return undefined;
  const code = guideCodeForSlug(slug);
  if (!code) return undefined;
  const name = guideCountryName(code) ?? slug;
  const guide = getCountryGuide(slug);
  if (!guide) {
    return {
      title: clampSeoTitle(`Guide ${name} : en cours de vérification | ${SITE}`),
      description: `Le guide ${name} est en cours de vérification. Consultez nos procédures et e-Visas en attendant.`,
      heading: `${name} : guide en cours de vérification`,
      lead: "Nous ne publions un guide qu'après vérification complète de son contenu.",
      noindex: true,
    };
  }
  const labels = guide.pathways.map((item) => PATHWAY_LABELS[item.pathway].toLowerCase()).join(", ");
  return {
    title: clampSeoTitle(`Visa ${name} : ${labels} | ${SITE}`),
    description: clampSeoDescription(`Étapes, pièces, délais et frais pour ${labels} (${name}). Repères vérifiés${guide.updatedAt ? ` le ${guideDateLabel(guide.updatedAt)}` : ""}.`),
    heading: `${name} : visa et procédures`,
    lead: `Repères vérifiés pour ${labels}.`,
  };
};

const yesNo = (value: boolean | null, yes: string, no: string) => (value === null ? null : value ? yes : no);

/** Détail complet pour le lecteur ; aucune adresse de source officielle : elles restent côté administration. */
const guideBodyHtml = (guide: CountryGuide) => guide.pathways.map((item) => {
  const programs = item.programs.map((program) => {
    const facts = [
      program.routeType ? ROUTE_TYPE_LABELS[program.routeType as keyof typeof ROUTE_TYPE_LABELS] : null,
      program.offerRequired ? OFFER_REQUIREMENT_LABELS[program.offerRequired as keyof typeof OFFER_REQUIREMENT_LABELS] : null,
      yesNo(program.sponsorLicenceRequired, "Employeur agréé exigé", "Employeur agréé non exigé"),
      yesNo(program.labourMarketTest, "Test du marché du travail", "Sans test du marché du travail"),
      yesNo(program.renewable, "Renouvelable", "Non renouvelable"),
      yesNo(program.familyAllowed, "Famille admise", "Famille non admise"),
    ].filter(Boolean).join(" · ");
    const notes = [program.legalBasis, program.salaryNote, program.durationNote, program.feesNote, program.processingNote, program.residencePathNote].filter(Boolean).map((note) => `<p>${esc(String(note))}</p>`).join("");
    const steps = program.steps.length
      ? `<ol>${program.steps.map((step) => `<li><strong>${esc(STEP_ACTOR_LABELS[step.actor as keyof typeof STEP_ACTOR_LABELS] ?? step.actor)} :</strong> ${esc(step.title)}${step.description ? ` — ${esc(step.description)}` : ""}${step.documents.length ? ` Pièces : ${esc(step.documents.join(", "))}.` : ""}${step.delayNote ? ` Délai : ${esc(step.delayNote)}.` : ""}${step.feeNote ? ` Frais : ${esc(step.feeNote)}.` : ""}</li>`).join("")}</ol>`
      : "";
    return `<article><h3>${esc(program.nameFr || program.officialName)}</h3>${facts ? `<p>${esc(facts)}</p>` : ""}${notes}${steps}</article>`;
  }).join("");
  return `<section aria-label="${esc(PATHWAY_LABELS[item.pathway])} ${esc(guide.name)}"><h2>${esc(PATHWAY_LABELS[item.pathway])} : ${esc(guide.name)}</h2>${item.summary ? `<p>${esc(item.summary)}</p>` : ""}${programs}${item.verifiedAt ? `<p>Repères vérifiés le ${esc(guideDateLabel(item.verifiedAt) ?? "")}.</p>` : ""}</section>`;
}).join("") + `<section aria-label="Lancer ma procédure"><h2>Lancer ma procédure avec ${esc(SITE)}</h2><p>Ces repères sont indicatifs. Un conseiller confirme chaque exigence au moment d'instruire votre dossier, puis vous accompagne dans les démarches. <a href="/#evaluation-multi">Évaluer mon profil gratuitement</a></p></section>`;

const publicNav = `<nav aria-label="Navigation publique pré-rendue"><a href="/">Accueil</a><a href="/procedures">Procédures</a><a href="/evisas">e-Visas</a><a href="/tarifs">Tarifs</a><a href="/sources-officielles">Sources officielles</a><a href="/plan-du-site">Plan du site</a></nav>`;
const OFFICIAL_SOURCE_DESTINATIONS = [
  ["canada", "Canada", "Immigration, Réfugiés et Citoyenneté Canada"],
  ["france", "France", "France-Visas"],
  ["allemagne", "Allemagne", "Ministère fédéral des Affaires étrangères"],
  ["belgique", "Belgique", "SPF Affaires étrangères"],
  ["espagne", "Espagne", "Ministère des Affaires étrangères"],
  ["italie", "Italie", "Ministère des Affaires étrangères"],
  ["luxembourg", "Luxembourg", "Gouvernement du Luxembourg"],
  ["portugal", "Portugal", "Ministère des Affaires étrangères"],
  ["royaume-uni", "Royaume-Uni", "GOV.UK — Visas et immigration"],
  ["suisse", "Suisse", "Secrétariat d’État aux migrations"],
  ["australie", "Australie", "Department of Home Affairs"],
  ["etats-unis", "États-Unis", "U.S. Department of State"],
] as const;

type PrerenderPair = { title: string; text: string };
type PrerenderFaq = { question: string; answer: string };
const prerenderSteps = (title: string, steps: PrerenderPair[]) => `<section aria-label="${esc(title)}"><h2>${esc(title)}</h2><ol>${steps.map((step) => `<li><strong>${esc(step.title)}</strong> — ${esc(step.text)}</li>`).join("")}</ol></section>`;
const prerenderPairs = (title: string, items: PrerenderPair[]) => `<section aria-label="${esc(title)}"><h2>${esc(title)}</h2><ul>${items.map((item) => `<li><strong>${esc(item.title)}</strong> — ${esc(item.text)}</li>`).join("")}</ul></section>`;
const prerenderList = (title: string, items: string[]) => `<section aria-label="${esc(title)}"><h2>${esc(title)}</h2><ul>${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul></section>`;
const prerenderFaq = (title: string, items: PrerenderFaq[]) => `<section aria-label="${esc(title)}"><h2>${esc(title)}</h2>${items.map((item) => `<h3>${esc(item.question)}</h3><p>${esc(item.answer)}</p>`).join("")}</section>`;

/** Contenu des pages enrichies (campagne d'octobre 2026), lisible sans JavaScript : mêmes textes que les pages, issus des mêmes données. */
export const CAMPAIGN_PRERENDER: Record<string, () => string> = {
  "/partenaires": () => prerenderPairs(PARTNERS_WHY.fr.title, PARTNERS_WHY.fr.items) + prerenderSteps(PARTNERS_PROCESS.fr.title, PARTNERS_PROCESS.fr.steps) + prerenderPairs(PARTNERS_GUARANTEES.fr.title, PARTNERS_GUARANTEES.fr.items) + prerenderList(PARTNERS_MODEL.fr.title, PARTNERS_MODEL.fr.items),
  "/en/partners": () => prerenderPairs(PARTNERS_WHY.en.title, PARTNERS_WHY.en.items) + prerenderSteps(PARTNERS_PROCESS.en.title, PARTNERS_PROCESS.en.steps) + prerenderPairs(PARTNERS_GUARANTEES.en.title, PARTNERS_GUARANTEES.en.items) + prerenderList(PARTNERS_MODEL.en.title, PARTNERS_MODEL.en.items),
  "/employeurs": () => prerenderSteps("Comment fonctionne l’accès employeur", campaignPartners.EMPLOYER_HOW_STEPS) + prerenderList("Ce que vous voyez d’un profil", campaignPartners.EMPLOYER_VISIBLE) + prerenderList("Ce que vous ne voyez jamais", campaignPartners.EMPLOYER_HIDDEN) + prerenderPairs("Les règles du partage", campaignPartners.EMPLOYER_COMMITMENTS) + prerenderFaq("Questions des employeurs", campaignPartners.EMPLOYER_FAQ),
  "/agences-placement": () => prerenderSteps("Devenir agence partenaire", campaignPartners.AGENCY_PARTNER_STEPS) + prerenderList("Ce que nous attendons d’une agence", campaignPartners.AGENCY_PARTNER_CRITERIA) + prerenderFaq("Questions des agences", campaignPartners.AGENCY_PARTNER_FAQ),
  "/ambassador-program": () => prerenderSteps("Comment fonctionne le programme", campaignPartners.AMBASSADOR_HOW_STEPS) + prerenderList("Ce que vous pouvez dire", campaignPartners.AMBASSADOR_YOU_CAN_SAY) + prerenderList("Ce qu’il ne faut jamais dire", campaignPartners.AMBASSADOR_NEVER_SAY) + prerenderFaq("Questions des ambassadeurs", campaignPartners.AMBASSADOR_FAQ),
  "/paiement": () => prerenderSteps("Comment payer, étape par étape", campaignDocs.PAY_STEPS) + prerenderList("Après votre paiement", campaignDocs.PAY_AFTER) + prerenderFaq("Questions sur le paiement", campaignDocs.PAY_FAQ),
  "/cni-passeport": () => prerenderList("Avant de déposer votre demande", campaignDocs.CNI_BEFORE_CHECKLIST) + prerenderSteps("En cas de perte ou de vol", campaignDocs.CNI_LOST_STEPS) + prerenderList("Les pièges à éviter", campaignDocs.CNI_COMMON_ERRORS),
  "/conformite-documents": () => prerenderPairs("Les six familles de pièces", campaignDocs.DOC_FAMILIES) + prerenderList("Bien préparer vos fichiers", campaignDocs.DOC_FORMAT_RULES) + prerenderSteps("Traduction, légalisation, apostille", campaignDocs.DOC_FORMALITIES) + prerenderList("Les erreurs qui font renvoyer un dossier", campaignDocs.DOC_COMMON_ERRORS) + prerenderFaq("Questions sur les documents", campaignDocs.DOC_FAQ),
  "/traduction/order": () => prerenderSteps("Comment se déroule la traduction", campaignTranslation.TRANSLATION_STEPS) + prerenderList("Préparer votre document", campaignTranslation.TRANSLATION_PREPARE) + prerenderFaq("Questions sur la traduction", campaignTranslation.TRANSLATION_FAQ),
  "/schengen": () => prerenderList("Les erreurs qui font refuser un dossier", campaignPages.SCHENGEN_COMMON_ERRORS) + prerenderFaq("Questions sur le visa Schengen", campaignPages.SCHENGEN_FAQ),
  "/about": () => `<section aria-label="Identité de l’agence"><h2>3M TRAVEL AGENCY</h2><p>${esc(BRAND_OWNERSHIP_FR)}</p><p>${esc(COMPANY_FOUNDER.name)}, fondateur et PDG de ${esc(GROUP_LEGAL_NAME)}.</p></section>` + prerenderFaq("Questions sur l’agence", campaignPages.ABOUT_FAQ),
};

const routeSpecificPrerender = (path: string) => {
  const campaignPage = CAMPAIGN_PRERENDER[path];
  if (campaignPage) return campaignPage();
  if (path === "/") {
    const yaounde = COMPANY_PROFILE.offices.cameroon;
    const ottawa = COMPANY_PROFILE.offices.ottawa;
    const ids = COMPANY_PROFILE.legalIdentifiers;
    return [
      `<section aria-label="Accueil 3M TRAVEL AGENCY"><h2>${esc(BRAND_PUBLIC_NAME)} — de l’Afrique vers le monde</h2><p>Voyages, visas, études et mobilité internationale : évaluation gratuite sans compte obligatoire, accompagnement documenté, bureaux à Yaoundé et Ottawa. Aucune décision de visa ou d’emploi n’est garantie.</p></section>`,
      `<section aria-label="Preuve d’enregistrement vérifiable"><h2>Identité légale</h2><p>${esc(ids.country)}. Registre : ${esc(ids.registryAuthority)}. N° RCCM : ${esc(ids.registration)}. NIU : ${esc(ids.taxpayerId)}.</p>${SINCE_STATEMENT_FR ? `<p>${esc(SINCE_STATEMENT_FR)}</p>` : ""}<p><a href="${esc(ids.registryPortalUrl)}" rel="noopener noreferrer">Portail RCCM Cameroun (OHADA)</a> · <a href="${esc(ids.registrySearchUrl)}" rel="noopener noreferrer">Recherche au registre</a> · <a href="/about">À propos</a></p></section>`,
      `<section aria-label="Services principaux"><h2>Services</h2><ul><li><a href="/?project=travail#evaluation-multi">Évaluation gratuite (sans compte)</a></li><li><a href="/procedures">Procédures et destinations</a></li><li><a href="/travail">Visa travail</a></li><li><a href="/etudes">Visa études</a></li><li><a href="/flights">Vols et réservation</a></li><li><a href="/tarifs">Tarifs et honoraires</a></li><li><a href="/sources-officielles">Sources officielles</a></li><li><a href="/contact">Contact</a></li><li><a href="/about">À propos</a></li><li><a href="/mentions-legales">Mentions légales</a></li><li><a href="/conditions-utilisation">Conditions d’utilisation</a></li><li><a href="/politique-confidentialite">Politique de confidentialité</a></li></ul></section>`,
      `<section aria-label="Destinations prioritaires"><h2>Corridors les plus demandés</h2><ul><li><a href="/canada">Canada</a></li><li><a href="/procedures/france-visiteur">France — visiteur</a></li><li><a href="/procedures/france-etudes">France — études</a></li><li><a href="/procedures/france-travail">France — travail</a></li><li><a href="/procedures/allemagne-travail">Allemagne — travail</a></li><li><a href="/schengen">Espace Schengen</a></li></ul></section>`,
      `<section aria-label="Bureaux"><h2>Bureaux et canaux</h2><p><strong>${esc(yaounde.label)}</strong> — ${yaounde.addressLines.map(esc).join(", ")}. ${esc(COMPANY_PROFILE.contactRoles.yaoundeWhatsapp)} : ${esc(yaounde.whatsappDisplay)}${yaounde.phoneDisplay ? ` · ${esc(COMPANY_PROFILE.contactRoles.yaoundePhone)} : ${esc(yaounde.phoneDisplay)}` : ""}. ${esc(yaounde.openingHours.join(" · "))}</p><p><strong>${esc(ottawa.label)}</strong> — ${ottawa.addressLines.map(esc).join(", ")}. ${esc(COMPANY_PROFILE.contactRoles.ottawaWhatsapp)} : ${esc(ottawa.whatsappDisplay)}. ${esc(ottawa.openingHours.join(" · "))}</p><p>Délai de réponse indicatif : ${esc(COMPANY_PROFILE.responseSla.label)}. ${esc(COMPANY_PROFILE.responseSla.definition)}</p><p><a href="mailto:${esc(COMPANY_PROFILE.publicEmail)}">${esc(COMPANY_PROFILE.publicEmail)}</a> · <a href="/contact">Page contact</a> · <a href="/tarifs">Tarifs</a></p></section>`,
    ].join("");
  }
  if (path === "/en") {
    const links = PUBLIC_DESTINATION_DETAILS
      .map((detail) => getEnglishContentByFrId(detail.procedure.id))
      .filter((entry): entry is ProcedureEnglishContent => Boolean(entry))
      .map((entry) => `<li><a href="/en/procedures/${encodeURIComponent(entry.enSlug)}">${esc(entry.description)}</a></li>`)
      .join("");
    return `<section aria-label="Mobility services"><h2>Prepare your international mobility project</h2><p>Discover our most requested procedures, verified institutional sources, and a free initial evaluation before any step.</p><p><a href="${EN_FREE_ASSESSMENT_PATH}?project=travail&amp;destination=canada#evaluation-multi">Start the free evaluation</a> · <a href="/en/procedures">Explore all procedures</a> · <a href="${TRUST_PAGE_PATHS.en}">Proof and trust</a> · <a href="/sources-officielles">View official sources</a></p></section><section aria-label="Priority destinations"><h2>Most requested procedures from Yaoundé</h2><ul>${links}</ul></section>`
      + `<section aria-label="Where to start"><h2>Where to start</h2><ul>${EN_HOME_PATHWAYS.map((item) => `<li><a href="${item.href}">${esc(item.title)}</a> — ${esc(item.text)}</li>`).join("")}</ul></section>`
      + `<section aria-label="How it works"><h2>How it works: eight steps, one path</h2><ol>${EN_HOME_STEPS.map((step) => `<li><strong>${esc(step.title)}</strong> — ${esc(step.text)}</li>`).join("")}</ol></section>`
      + `<section aria-label="Free tools"><h2>Free tools</h2><ul>${EN_HOME_TOOLS.map((tool) => `<li><a href="${tool.href}">${esc(tool.title)}</a> — ${esc(tool.text)} (${esc(tool.note)})</li>`).join("")}</ul></section>`
      + `<section aria-label="${esc(EN_HOME_CENTRAL_AFRICA.title)}"><h2>${esc(EN_HOME_CENTRAL_AFRICA.title)}</h2><p>${esc(EN_HOME_CENTRAL_AFRICA.text)} <a href="${EN_HOME_CENTRAL_AFRICA.href}">${esc(EN_HOME_CENTRAL_AFRICA.cta)}</a></p></section>`;
  }
  if (path === "/en/faq") {
    return EN_FAQ_GROUPS.map((group) => `<section aria-label="${esc(group.title)}"><h2>${esc(group.title)}</h2>${group.items.map((item) => `<h3>${esc(item.question)}</h3><p>${esc(item.answer)}</p>`).join("")}</section>`).join("");
  }
  if (path === "/en/verify-an-agency") {
    return `<section aria-label="Warning signs"><h2>Warning signs</h2><ul>${EN_AGENCY_RED_FLAGS.map((flag) => `<li><strong>${esc(flag.title)}</strong> — ${esc(flag.text)}</li>`).join("")}</ul></section><section aria-label="Checks before paying"><h2>What to check before paying</h2><ol>${EN_AGENCY_CHECKS.map((step) => `<li><strong>${esc(step.title)}</strong> — ${esc(step.text)}</li>`).join("")}</ol></section>`;
  }
  if (path === "/guides") {
    return `<section aria-label="Tous les guides"><h2>Tous les guides</h2><ul>${GUIDES.map((guide) => `<li><a href="/guides/${esc(guide.slug)}">${esc(guide.title)}</a> — ${esc(guide.description)}</li>`).join("")}</ul></section>`;
  }
  const guideForPath = path.startsWith("/guides/") ? getGuide(path.slice("/guides/".length)) : undefined;
  if (guideForPath) {
    const sections = guideForPath.sections.map((section) => `<section aria-label="${esc(section.title)}"><h2>${esc(section.title)}</h2>${(section.paragraphs ?? []).map((paragraph) => `<p>${esc(paragraph)}</p>`).join("")}${section.bullets ? `<ul>${section.bullets.map((bullet) => `<li>${esc(bullet)}</li>`).join("")}</ul>` : ""}</section>`).join("");
    const faq = `<section aria-label="Questions"><h2>Questions sur ce sujet</h2>${guideForPath.faq.map((item) => `<h3>${esc(item.question)}</h3><p>${esc(item.answer)}</p>`).join("")}</section>`;
    return sections + faq;
  }
  if (path === "/faq") {
    return FAQ_GENERAL_GROUPS.map((group) => `<section aria-label="${esc(group.title)}"><h2>${esc(group.title)}</h2>${group.items.map((item) => `<h3>${esc(item.question)}</h3><p>${esc(item.answer)}</p>`).join("")}</section>`).join("");
  }
  if (path === "/verifier-une-agence") {
    return `<section aria-label="Signaux d’alerte"><h2>Les signaux d’alerte</h2><ul>${AGENCY_RED_FLAGS.map((flag) => `<li><strong>${esc(flag.title)}</strong> — ${esc(flag.text)}</li>`).join("")}</ul></section><section aria-label="Vérifications avant paiement"><h2>Ce qu’il faut vérifier avant de payer</h2><ol>${AGENCY_CHECKS.map((step) => `<li><strong>${esc(step.title)}</strong> — ${esc(step.text)}</li>`).join("")}</ol></section>`;
  }
  if (path === "/alerte-arnaque") {
    const c = COMPANY_PROFILE.offices;
    return `<section aria-label="Nos seuls canaux officiels"><h2>Nos seuls canaux officiels</h2><ul><li>WhatsApp Yaoundé (canal principal) : ${esc(c.cameroon.whatsappDisplay)}</li><li>Ligne fixe Yaoundé (appels) : ${esc(c.cameroon.phoneDisplay)}</li><li>WhatsApp Ottawa (sur rendez-vous) : ${esc(c.ottawa.whatsappDisplay)}</li><li>E-mail : ${esc(COMPANY_PROFILE.publicEmail)}</li></ul></section>`
      + `<section aria-label="Avant de répondre ou de payer"><h2>Avant de répondre ou de payer</h2><p>Aucune agence sérieuse ne promet un visa, un emploi ou une admission « garantis » : vérifiez toujours l’expéditeur sur un canal officiel avant de payer.</p></section>`;
  }
  if (path === "/canada/crs") {
    return `<section aria-label="Calculatrice CRS Canada"><h2>Simulateur du Système de classement global</h2><p>Le parcours dédié Canada permet d’examiner l’âge, les études, les langues officielles, l’expérience canadienne, le conjoint, la transférabilité et les points additionnels.</p><p>Les quatre compétences linguistiques — lecture, écriture, écoute et expression orale — doivent être saisies selon le test reconnu par IRCC.</p><p><a href="https://www.canada.ca/fr/immigration-refugies-citoyennete/services/immigrer-canada/entree-express/verifier-note.html#calculatrice" target="_blank" rel="noopener noreferrer">Comparer avec la calculatrice officielle IRCC</a> · <a href="/evaluation?destination=canada">Faire une évaluation complète du profil</a> · <a href="/canada">Retourner à la page Canada</a></p></section>`;
  }
  if (path === "/en/canada/crs") {
    return `<section aria-label="Canada CRS calculator"><h2>Comprehensive Ranking System simulator</h2><p>The dedicated Canada pathway reviews age, education, official languages, Canadian experience, spouse, transferability and additional points.</p><p>The four language skills — reading, writing, listening and speaking — must be entered according to the test recognised by IRCC. The calculator questions currently follow the French IRCC form.</p><p><a href="https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/check-score.html" target="_blank" rel="noopener noreferrer">Compare with the official IRCC calculator</a> · <a href="/evaluation?destination=canada">Request a full profile assessment</a> · <a href="/canada">Return to the Canada page</a></p></section>`;
  }
  if (path === "/travail") {
    return `<section aria-label="Hub visa travail"><h2>Travailler à l’international</h2><p>Corridor Afrique → Canada, Europe et Golfe : évaluation de profil, pièces employeur et préparation des autorisations — sans promesse d’emploi ou de visa.</p><ul><li><a href="/canada">Canada</a></li><li><a href="/procedures/allemagne-travail">Allemagne</a></li><li><a href="/procedures/luxembourg">Luxembourg</a></li><li><a href="/procedures/france-travail">France</a></li><li><a href="/procedures/pays-bas-travail">Pays-Bas</a></li><li><a href="/procedures/australie-travail">Australie</a></li><li><a href="/procedures/qatar-travail">Qatar</a></li><li><a href="/procedures/royaume-uni-travail">Royaume-Uni</a></li></ul><p><a href="/?project=travail#evaluation-multi">Évaluer mon profil travail</a> · <a href="/etudes">Parcours études</a> · <a href="/procedures">Toutes les procédures</a></p></section>`;
  }
  if (path === "/ressources") {
    const countries = listCountryResourcePages()
      .map((page) => `<li><a href="${esc(page.path)}">${esc(page.flag)} ${esc(page.country)} — ${page.resources.length} guide(s)</a></li>`)
      .join("");
    return `<section aria-label="Bibliothèque de ressources par pays"><h2>Guides PDF par destination</h2><p>Chaque pays regroupe les fiches travail, études et visite publiées par 3M TRAVEL AGENCY.</p><ul>${countries}</ul><p><a href="/guide-procedures">Ouvrir le guide des procédures</a> · <a href="/?project=travail#evaluation-multi">Commencer l’évaluation</a></p></section>`;
  }
  {
    const resourceMatch = path.match(/^\/ressources\/([^/]+)$/);
    if (resourceMatch) {
      let slug = resourceMatch[1];
      try { slug = decodeURIComponent(slug); } catch { /* keep */ }
      const page = getCountryResourcePage(slug);
      if (page) {
        const lead = countryResourceLead(page, "fr");
        const docs = page.resources
          .map((resource) => `<li><a href="${esc(resource.url)}">${esc(resource.title)}</a></li>`)
          .join("");
        const evalProject = normalizePublicEvaluationProject(primaryEvalProjectForPage(page)) ?? "travail";
        return `<section aria-label="Guides ${esc(page.country)}"><h2>Guides ${esc(page.country)}</h2><p>${esc(lead)}</p><ul>${docs}</ul><p><a href="/ressources">Retour à la bibliothèque</a> · <a href="/?project=${esc(evalProject)}&amp;destination=${esc(page.slug)}#evaluation-multi">Évaluer mon profil</a>${page.officialSources[0] ? ` · <a href="${esc(page.officialSources[0].url)}" rel="noreferrer">Source officielle</a>` : ""}</p></section>`;
      }
    }
  }
  if (path === "/procedures/comparaison") {
    return `<section aria-label="Comparateur de corridors"><h2>Comparateur de corridors</h2><p>Comparez des packs Afrique → Canada, Europe et Golfe selon votre profil. Les scores sont indicatifs et enregistrés sur votre appareil.</p><ul><li>Corridor travail · Canada &amp; Europe</li><li>Corridor études · destinations prioritaires</li><li>Corridor travail · Golfe &amp; Océanie</li></ul><p><a href="/travail">Hub Travail</a> · <a href="/etudes">Hub Études</a> · <a href="/ressources">Bibliothèque pays</a> · <a href="/?project=travail#evaluation-multi">Évaluer mon profil</a></p></section>`;
  }
  if (path === "/contact") {
    const yaounde = COMPANY_PROFILE.offices.cameroon;
    const ottawa = COMPANY_PROFILE.offices.ottawa;
    return `<section aria-label="Coordonnées de 3M TRAVEL AGENCY"><h2>Coordonnées et bureaux</h2><p>${esc(BRAND_OWNERSHIP_FR)}</p><p><strong>Numéros Yaoundé : WhatsApp et fixe</strong>. WhatsApp ${esc(yaounde.whatsappDisplay)} = canal principal (messages, dossiers, urgences) ; fixe ${esc(yaounde.phoneDisplay || "")} = appels vocaux uniquement (pas WhatsApp). Ottawa ${esc(ottawa.whatsappDisplay)} = WhatsApp secondaire, coordination Canada sur rendez-vous.</p><article><h3>${esc(yaounde.label)}</h3><p>${yaounde.addressLines.map(esc).join("<br />")}</p><p>${esc(COMPANY_PROFILE.contactRoles.yaoundeWhatsapp)} : <a href="https://wa.me/${esc(yaounde.whatsappNumber)}">${esc(yaounde.whatsappDisplay)}</a>${yaounde.phoneDisplay ? ` · ${esc(COMPANY_PROFILE.contactRoles.yaoundePhone)} : <a href="tel:${esc(yaounde.phoneDisplay.replace(/\s/g, ""))}">${esc(yaounde.phoneDisplay)}</a>` : ""}</p><p>${esc(yaounde.openingHours.join(" · "))}</p></article><article><h3>${esc(ottawa.label)}</h3><p>${ottawa.addressLines.map(esc).join("<br />")}</p><p>${esc(COMPANY_PROFILE.contactRoles.ottawaWhatsapp)} : <a href="https://wa.me/${esc(ottawa.whatsappNumber)}">${esc(ottawa.whatsappDisplay)}</a></p><p>${esc(ottawa.openingHours.join(" · "))}</p></article><p>Délai indicatif : ${esc(COMPANY_PROFILE.responseSla.label)}. ${esc(COMPANY_PROFILE.responseSla.definition)}</p><p><a href="mailto:${esc(COMPANY_PROFILE.publicEmail)}">${esc(COMPANY_PROFILE.publicEmail)}</a> · <a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(yaounde.mapQuery)}">Ouvrir la carte de Yaoundé</a></p></section>`;
  }
  if (path === "/accessibilite") {
    return `<section aria-label="Accessibilité"><h2>Accessibilité</h2><p>${esc(BRAND_OWNERSHIP_FR)}</p><p>Nous cherchons à rendre le site utilisable par le plus grand nombre ; signalez-nous toute difficulté rencontrée.</p><p><a href="/contact">Page Contact</a></p></section>`;
  }
  if (path === "/en/accessibilite") {
    return `<section aria-label="Accessibility"><h2>Accessibility</h2><p>${esc(BRAND_OWNERSHIP_EN)}</p><p>We aim to make the website usable by as many people as possible; tell us about any difficulty you meet.</p><p><a href="/en/contact">Contact page</a></p></section>`;
  }
  if (path === "/conditions-utilisation") {
    return `<section aria-label="Conditions d’utilisation"><h2>Conditions d’utilisation</h2><p>${esc(BRAND_OWNERSHIP_FR)}</p><p>Le site est édité par ${esc(COMPANY_PROFILE.legalDisplayName)}, agence enregistrée au RCCM sous le numéro ${esc(COMPANY_PROFILE.legalIdentifiers.registration)}. Les services d’accompagnement ne remplacent ni les autorités compétentes ni les décisions de partenaires externes.</p><p><a href="/tarifs">Tarifs</a> · <a href="/politique-confidentialite">Politique de confidentialité</a> · <a href="/mentions-legales">Mentions légales</a></p></section>`;
  }
  if (path === "/mentions-legales") {
    const yaounde = COMPANY_PROFILE.offices.cameroon;
    return `<section aria-label="Mentions légales"><h2>Mentions légales</h2><p>${esc(BRAND_OWNERSHIP_FR)}</p><p>Éditeur : ${esc(COMPANY_PROFILE.legalDisplayName)}. ${esc(COMPANY_PROFILE.legalForm)}. RCCM ${esc(COMPANY_PROFILE.legalIdentifiers.registration)}, NIU ${esc(COMPANY_PROFILE.legalIdentifiers.taxpayerId)}. Siège : ${yaounde.addressLines.map(esc).join(", ")}.</p><p>Directeur de la publication : ${esc(COMPANY_FOUNDER.name)}. Hébergeur : ${esc(COMPANY_PROFILE.hosting.providerName)}. Contact : <a href="mailto:${esc(COMPANY_PROFILE.publicEmail)}">${esc(COMPANY_PROFILE.publicEmail)}</a>.</p><p>${esc(COMPANY_PROFILE.groupRole)}</p><p>Le domaine officiel est www.3mtravelagency.com ; 3mtravelagency.click doit renvoyer en 301 vers le .com.</p><p><a href="/conditions-utilisation">Conditions d’utilisation</a> · <a href="/politique-confidentialite">Politique de confidentialité</a></p></section>`;
  }
  if (path === "/politique-confidentialite") {
    const yaounde = COMPANY_PROFILE.offices.cameroon;
    return `<section aria-label="Politique de confidentialité" id="politique-confidentialite-complete"><h2>Politique de confidentialité — texte complet</h2><p>${esc(BRAND_OWNERSHIP_FR)}</p><p>Dernière mise à jour : 14 octobre 2026. Entité : ${esc(COMPANY_PROFILE.legalName)} (RCCM ${esc(COMPANY_PROFILE.legalIdentifiers.registration)}, NIU ${esc(COMPANY_PROFILE.legalIdentifiers.taxpayerId)}), Yaoundé, Biyem-Assi, Montée Chapelle Obili.</p><h3>1. Objet</h3><p>3M GROUP SARL accorde une importance particulière à la protection des données personnelles de ses clients et visiteurs.</p><h3>2. En résumé</h3><ul><li>Qui consulte vos documents : vous (Mon espace) et les conseillers 3M affectés à votre dossier. Pas de consultation publique ni par des partenaires B2B, sauf transmission volontaire vers une autorité pour votre procédure.</li><li>Conservation : pendant le traitement actif, puis archivage interne jusqu’à 5 ans après clôture (obligations comptables / litiges), sauf suppression anticipée recevable.</li></ul><h3>3. Données collectées</h3><p>Identité (nom, prénom, date de naissance, nationalité), coordonnées (e-mail, téléphone, adresse), documents d’immigration (passeport, diplômes, relevés, casier, justificatifs financiers), données de connexion du compte candidat.</p><h3>4. Finalités</h3><p>Évaluation d’éligibilité, constitution et suivi de dossier, communication liée au dossier, amélioration des services.</p><h3>5. Qui peut consulter vos documents</h3><ul><li>Vous, via Mon espace</li><li>L’équipe 3M affectée à votre dossier</li><li>Autorités compétentes uniquement si la transmission est nécessaire à votre démarche</li><li>Non concernés : public, moteurs de recherche, partenaires B2B (profils anonymisés seulement avec consentement)</li></ul><p>Vos données ne sont jamais vendues à des tiers à des fins commerciales.</p><h3>6. Conservation — combien de temps</h3><ul><li>Dossier actif : durée du traitement</li><li>Après clôture : jusqu’à 5 ans</li><li>Suppression anticipée : demande à ${esc(COMPANY_PROFILE.publicEmail)}</li></ul><h3>7. Sécurité</h3><p>Chiffrement SSL ; authentification du coffre. Seuls votre compte et l’équipe 3M affectée y accèdent.</p><h3>8. Vos droits</h3><p>Droits d’accès, rectification et suppression : ${esc(COMPANY_PROFILE.publicEmail)} ou WhatsApp ${esc(yaounde.whatsappDisplay)}.</p><h3>9. Cookies</h3><p>Cookies techniques nécessaires au fonctionnement (session, préférences).</p><h3>10. Contact</h3><p>${esc(COMPANY_PROFILE.legalName)} — Yaoundé, Biyem-Assi. ${esc(COMPANY_PROFILE.publicEmail)}. WhatsApp (canal principal) : ${esc(yaounde.whatsappDisplay)} · Fixe (appels) : ${esc(yaounde.phoneDisplay || "")}.</p></section>`;
  }
  if (path === "/sources-officielles") {
    const sources = OFFICIAL_SOURCE_DESTINATIONS.map(([key, country, authority]) => {
      const portal = OFFICIAL_CONSULAR_PORTALS[key];
      return portal ? `<article><h2>${esc(country)}</h2><p><strong>${esc(authority)}</strong><br />${esc(portal.label)}</p><p>Dernière vérification : ${esc(portal.verifiedAt)}. Les exigences peuvent changer.</p><p><a href="${esc(portal.url)}" target="_blank" rel="noopener noreferrer">Ouvrir la source officielle</a></p></article>` : "";
    }).join("");
    return `<section aria-label="Portails institutionnels"><h2>Portails institutionnels vérifiés</h2><p>Les liens ci-dessous ne constituent ni une garantie d’éligibilité, ni une soumission, ni une décision. Confirmez la procédure correspondant à votre nationalité et à votre projet.</p>${sources}</section>`;
  }
  if (path === "/tarifs") {
    return `<section aria-label="Informations tarifaires"><h2>Comprendre les tarifs avant de vous engager</h2><p>${esc(BRAND_OWNERSHIP_FR)}</p><article><h3>Fourchettes par type de service</h3><p>e-Visa / court séjour : 65 000 – 150 000 FCFA · Schengen / études Europe : 200 000 – 450 000 FCFA · Canada études : 350 000 – 800 000 FCFA · Canada travail : 350 000 – 800 000 FCFA (selon profil et programme). Honoraires indicatifs selon le profil, devis écrit avant engagement ; hors frais tiers.</p></article><article><h3>Exemple de devis — visa études France</h3><p>Ouverture 65 000 FCFA + accompagnement 180 000 FCFA + coordination dépôt 55 000 FCFA = total indicatif 300 000 FCFA. Devis écrit avant engagement.</p></article><article><h3>Ouverture de dossier — à partir de 65 000 FCFA</h3><p>Montant indicatif selon le profil ; confirmation écrite et reçu avant tout règlement.</p></article><article><h3>Services inclus</h3><p>Orientation, checklist documentaire, relecture des pièces, protocole et suivi de statut dans le périmètre écrit.</p></article><article><h3>Frais externes exclus</h3><p>Consulats, biométrie, examens médicaux, assurances, traductions, billets et frais universitaires.</p></article><article><h3>Étapes de paiement</h3><ol><li>Évaluation gratuite</li><li>Devis écrit</li><li>Protocole signé</li><li>Paiement canaux officiels + reçu</li><li>Suivi Mon espace</li></ol></article><article><h3>Annulation et remboursement — cas couverts (résumé public)</h3><ul><li>Évaluation gratuite : aucun paiement — rien à rembourser.</li><li>Avant paiement : aucun engagement financier.</li><li>Après paiement / phase engagée : frais d’ouverture et diligences déjà réalisées en principe non remboursables (protocole + reçu), sauf disposition légale impérative contraire ; situation particulière examinée selon le protocole signé.</li><li>Frais tiers déjà versés : règles des organismes concernés.</li><li>Refus de visa ou résultat négatif : pas de remboursement automatique des honoraires.</li></ul><p>Le détail figure dans le protocole signé et les <a href="/conditions-utilisation#annulation">conditions d’utilisation</a>.</p></article><p><a href="/?project=travail#evaluation-multi">Demander une orientation</a> · <a href="/conditions-utilisation#annulation">Conditions d’utilisation</a></p></section>`;
  }
  if (path === "/plan-du-site") {
    const links = [["Accueil", "/"], ["Procédures et destinations", "/procedures"], ["e-Visas", "/evisas"], ["Tarifs", "/tarifs"], ["Contact", "/contact"], ["Sources officielles", "/sources-officielles"], ["Ressources", "/ressources"], ["Guides visa par pays", "/pays"], ["Guide des procédures", "/guide-procedures"], ["Créer un compte", "/register"], ["Connexion candidat", "/login"]] as const;
    return `<section aria-label="Navigation complète"><h2>Accéder rapidement aux services 3M TRAVEL AGENCY</h2><ul>${links.map(([label, href]) => `<li><a href="${href}">${label}</a></li>`).join("")}</ul></section>`;
  }
  if (path === "/procedures") {
    const featured = PUBLIC_DESTINATION_DETAILS.slice(0, 18);
    const germanyVisitor = PUBLIC_DESTINATION_DETAILS.find(({ procedure }) => procedure.id === "allemagne-visiteur");
    const featuredWithGermany = germanyVisitor && !featured.some(({ procedure }) => procedure.id === germanyVisitor.procedure.id) ? [...featured, germanyVisitor] : featured;
    const procedures = featuredWithGermany.map(({ procedure }) => `<li><a href="${procedurePagePath(encodeURIComponent(procedure.id))}">${esc(procedure.name)} — ${esc(procedure.visaType)}</a></li>`).join("");
    return `<section aria-label="Catalogue des procédures"><h2>Catalogue des procédures documentées</h2><p>Les fiches de procédures restent disponibles dans l’annuaire interactif. Pour accélérer le premier affichage, voici une sélection de destinations prioritaires ; utilisez la recherche pour accéder à toute la liste.</p><p>L’évaluation gratuite s’envoie sans compte ; un compte candidat gratuit, facultatif, permet ensuite d’enregistrer le dossier, de déposer un CV et de suivre le statut.</p><ul>${procedures}</ul><p><a href="/?project=travail#evaluation-multi">Évaluation gratuite (sans compte)</a> · <a href="/procedures#catalogue">Ouvrir l’annuaire interactif complet</a> · <a href="/sources-officielles">Consulter les sources officielles</a></p></section>`;
  }
  if (path === "/evisas") {
    const catalogue = evisasDatabaseComplete.map((entry) => `<li><a href="/evisa/${encodeURIComponent(entry.id)}">${esc(entry.country)}</a> — ${esc(entry.type)} · ${esc(entry.region)}</li>`).join("");
    return `<section aria-label="Aperçu de l’annuaire e-Visa"><h2>Annuaire des procédures e-Visa</h2><p>Les conditions de délivrance, nationalités admises, frais et délais doivent être confirmés sur le portail officiel de la destination avant toute démarche.</p><ul>${catalogue}</ul><p><a href="/contact">Demander une orientation à 3M TRAVEL AGENCY</a></p></section>`;
  }
  const evisaMatch = path.match(/^\/evisa\/([^/]+)$/);
  if (evisaMatch) {
    const destination = evisasDatabaseComplete.find((entry) => entry.id === evisaMatch[1]);
    if (!destination) return "";
    const steps = destination.steps.map((step) => `<li>${esc(step)}</li>`).join("");
    const officialPortal = destination.officialPortalUrl
      ? `<p><a href="${esc(destination.officialPortalUrl)}" target="_blank" rel="noopener noreferrer">${esc(destination.officialPortalLabel || "Consulter le portail officiel")}</a>${destination.officialVerifiedAt ? ` · Vérifié le ${esc(destination.officialVerifiedAt)}` : ""}</p>`
      : `<p>Le portail officiel doit être vérifié avant tout paiement ou dépôt de document.</p>`;
    return `<section aria-label="Détails e-Visa"><h2>${esc(destination.country)} : repères e-Visa</h2><p>${esc(destination.culture)}</p><p><strong>Type :</strong> ${esc(destination.type)} · <strong>Durée :</strong> ${esc(destination.duration)} · <strong>Délai :</strong> ${esc(destination.delay)} · <strong>Frais :</strong> ${esc(destination.fee)}</p><h2>Étapes à vérifier</h2><ol>${steps}</ol><p><strong>Documents :</strong> ${esc(destination.docs)}</p>${officialPortal}<p>Ces informations sont indicatives et à confirmer sur le portail officiel avant toute démarche, paiement ou réservation. La délivrance relève de l’autorité compétente : 3M TRAVEL AGENCY n’en garantit ni l’obtention ni les délais.</p><p><a href="/evisas">Retourner à l’annuaire e-Visa</a> · <a href="/contact">Demander une orientation</a></p></section>`;
  }
  if (path === "/outils/liste-de-pieces") {
    return `<section aria-label="Liste des pièces à préparer"><h2>Pays, projet, pièces</h2><p>Choisissez l'un des 196 pays et un projet : travail, études, visiteur, e-Visa, installation durable ou regroupement familial. La liste générale des pièces s'affiche, à cocher sur votre appareil. Elle est indicative : l'autorité du pays peut demander d'autres pièces.</p><p><a href="/pays">Guides par pays</a> · <a href="/procedures">Procédures détaillées</a> · <a href="/#evaluation-multi">Évaluer mon profil</a></p></section>`;
  }
  if (path === "/outils/budget-mobilite") {
    return `<section aria-label="Simulateur de budget"><h2>Votre budget, avec vos propres montants</h2><p>Visa ou permis, frais de dossier, traductions et légalisations, examens médicaux, test de langue, assurance, billet, logement à l'arrivée, frais de vie par mois et fonds à justifier : vous saisissez chaque montant relevé sur les sites officiels ou sur vos devis. Le total se calcule sur votre appareil, devise par devise, sans conversion, et sépare ce qui est dépensé de ce qui doit seulement être justifié. Le site ne propose aucun montant et ne garantit ni visa ni délai.</p><p><a href="/outils/liste-de-pieces">Liste des pièces à préparer</a> · <a href="/outils/parcours-mobilite">Quel parcours pour mon projet ?</a> · <a href="/guides/budget-vie-a-letranger">Guide : budget et vie à l'étranger</a></p></section>`;
  }
  if (path === "/quoi-de-neuf") {
    return `<section aria-label="Quoi de neuf"><h2>Changements de règles et de contenu</h2><p>Cette page liste, avec leur date, les changements de règles, de procédures et de contenu relevés par notre équipe, et renvoie vers la page concernée. Ces informations sont indicatives : vérifiez toujours auprès de l'autorité du pays avant de déposer un dossier.</p><p><a href="/guides">Guides pratiques</a> · <a href="/faq">Questions fréquentes</a></p></section>`;
  }
  if (path === "/outils/parcours-mobilite") {
    return `<section aria-label="Orientation mobilité"><h2>Cinq questions, une orientation</h2><p>Objectif (travail, études, court séjour, regroupement familial, installation), où vous en êtes, langue, calendrier et fonds : l'outil indique la famille de parcours qui correspond à votre situation, les points à surveiller et les premières étapes. L'orientation est générale et indicative : elle ne garantit ni visa ni délai.</p><p><a href="/#evaluation-multi">Évaluer mon profil</a> · <a href="/outils/liste-de-pieces">Liste des pièces à préparer</a> · <a href="/pays">Guides par pays</a></p></section>`;
  }
  if (path === "/en/outils/liste-de-pieces") {
    return `<section aria-label="Documents to prepare"><h2>Country, project, documents</h2><p>Choose one of 196 countries and a project: work, studies, visitor, e-Visa, long-term settlement or family reunification. The general document list appears, to tick on your device. It is indicative: the country’s authority may ask for other documents. Document names currently follow the French checklist used by the agency.</p><p><a href="/pays">Country guides</a> · <a href="/procedures">Detailed procedures</a> · <a href="/#evaluation-multi">Assess my profile</a></p></section>`;
  }
  if (path === "/en/outils/budget-mobilite") {
    return `<section aria-label="Budget simulator"><h2>Your budget, with your own amounts</h2><p>Visa or permit, file fees, translations and legalisations, medical exams, language test, insurance, ticket, housing on arrival, living costs per month and funds to document: you enter each amount taken from official websites or your quotes. The total is calculated on your device, currency by currency, without conversion, and separates what is spent from what only needs to be documented. The site proposes no amount and guarantees neither a visa nor a timeline.</p><p><a href="/en/outils/liste-de-pieces">Documents to prepare</a> · <a href="/en/outils/parcours-mobilite">Which pathway fits my project?</a> · <a href="/guides/budget-vie-a-letranger">Guide: budget and life abroad</a></p></section>`;
  }
  if (path === "/en/outils/parcours-mobilite") {
    return `<section aria-label="Mobility guidance"><h2>Five questions, one orientation</h2><p>Goal (work, studies, short stay, family reunification, settlement), where you are now, language, timeline and funds: the tool indicates the family of routes that matches your situation, the points to watch and the first steps. The guidance is general and indicative: it guarantees neither a visa nor a timeline.</p><p><a href="/#evaluation-multi">Assess my profile</a> · <a href="/en/outils/liste-de-pieces">Documents to prepare</a> · <a href="/pays">Country guides</a></p></section>`;
  }
  if (path === "/en/afrique-centrale") {
    return `<section aria-label="Central Africa"><h2>Your international mobility, from Central Africa</h2><p>Studies, work, travel, visas: 3M TRAVEL AGENCY supports candidates from Central Africa with a free assessment, a file prepared document by document, remote follow-up and clear fees in FCFA. Offices in Yaoundé and Ottawa.</p><p>No result is guaranteed: the final decision belongs to the authorities, institutions and employers.</p><p><a href="/consultation">Assess my project — free</a> · <a href="/en/outils/parcours-mobilite">Find my pathway</a> · <a href="/en/contact">Contact page</a></p></section>`;
  }
  if (path === "/en/application") {
    return `<section aria-label="Mobile app"><h2>The 3M Travel Agency app</h2><p>Track your file, upload documents by photo and get an alert at each step: same account and same file as on the website. Android direct download and iPhone home-screen install.</p><p><a href="/en/contact">A question about the app</a> · <a href="/en/faq">Frequently asked questions</a></p></section>`;
  }
  if (path === "/en/etudes") {
    return `<section aria-label="International study pathway"><h2>Study abroad with a documented file</h2><p>${esc(BRAND_OWNERSHIP_EN)}</p><p>From admission to the student visa, an adviser prepares each document with you — Campus France, IRCC, uni-assist and other official procedures. We promise neither admission nor a visa.</p><p><a href="/?project=etudes#evaluation-multi">Evaluate my project — free</a> · <a href="/en/procedures">Explore procedures</a> · <a href="/en/partner-universities">Partner universities</a></p></section>`;
  }
  if (path === "/en/travail") {
    return `<section aria-label="International work pathway"><h2>Work abroad: a prepared project</h2><p>${esc(BRAND_OWNERSHIP_EN)}</p><p>Canada, Europe and the Gulf: we assess your profile, prepare the documents requested by the employer and guide you through the authorisations. No job is promised.</p><ul><li><a href="/canada">Canada</a></li><li><a href="/procedures/allemagne-travail">Germany</a></li><li><a href="/procedures/luxembourg">Luxembourg</a></li><li><a href="/procedures/france-travail">France</a></li></ul><p><a href="/?project=travail#evaluation-multi">Evaluate my work profile</a> · <a href="/en/etudes">Study pathway</a> · <a href="/en/procedures">All procedures</a></p></section>`;
  }
  if (path === "/en/services") {
    return `<section aria-label="International services"><h2>One contact, one traceable file</h2><p>${esc(BRAND_OWNERSHIP_EN)}</p><p>Studies, work, immigration, visas, tickets, insurance, national ID, passport and e-Visa. Decisions belong to the authorities and providers concerned.</p><p><a href="/en/etudes">Study abroad</a> · <a href="/en/travail">Work abroad</a> · <a href="/en/evisas">Prepare an e-Visa</a> · <a href="/en/contact">Contact page</a></p></section>`;
  }
  if (path === "/en/evisas") {
    return `<section aria-label="e-Visa directory"><h2>e-Visa procedures and authorisations</h2><p>${esc(BRAND_OWNERSHIP_EN)}</p><p>See destinations eligible for an electronic e-Visa. Issuance conditions, nationalities, fees and timelines must be confirmed on the official portal before any step.</p><p><a href="/en/contact">Ask 3M TRAVEL AGENCY for guidance</a> · <a href="/en/procedures">Procedures directory</a></p></section>`;
  }
  if (path === PROOFS_PAGE_PATHS.fr || path === PROOFS_PAGE_PATHS.en) {
    const lang = path === PROOFS_PAGE_PATHS.en ? "en" : "fr";
    const groups = proofsByCountry(PROOF_PHOTOS);
    const total = proofDocumentCount(PROOF_PHOTOS);
    const summary = lang === "en"
      ? `<p>${total} documents shown on ${PROOF_PHOTOS.length} photos, ${groups.length} countries. Personal data is hidden by the 3M logo; each proof is published with the client's written consent.</p>`
      : `<p>${total} documents présentés sur ${PROOF_PHOTOS.length} photos, ${groups.length} pays. Les données personnelles sont masquées par le logo 3M ; chaque preuve est publiée avec l'accord écrit du client.</p>`;
    const index = `<ul>${groups.map((g) => `<li><a href="#${proofCountryAnchor(g.country)}">${esc(proofCountryLabel(g.country, lang))}</a> (${g.documents})</li>`).join("")}</ul>`;
    const sections = groups.map((g) => {
      const label = esc(proofCountryLabel(g.country, lang));
      const figures = g.photos.map((p) => {
        const caption = esc(lang === "en" ? (p.captionEn || p.caption) : p.caption);
        const alt = esc(lang === "en" ? (p.altEn || p.alt) : p.alt);
        return `<figure><img src="${esc(p.src)}" alt="${alt}" loading="lazy" decoding="async"><figcaption>${caption}</figcaption></figure>`;
      }).join("");
      return `<section id="${proofCountryAnchor(g.country)}"><h2>${label}${lang === "en" ? ": visas obtained" : " : visas obtenus"}</h2>${figures}</section>`;
    }).join("");
    const destinations = `<section id="${DESTINATIONS_SECTION_ID}"><h2>${lang === "en" ? "Our destinations in posters" : "Nos destinations en affiche"}</h2>${DESTINATION_DETAILS.map((d) => `<article><h3>${esc(d.name[lang])}</h3><img src="${esc(d.posters[0].src)}" alt="${esc(d.posters[0].alt[lang])}" width="${d.posters[0].width}" height="${d.posters[0].height}" loading="lazy" decoding="async"><p><strong>${lang === "en" ? "Work visa" : "Visa travail"} :</strong> ${esc(d.work[lang])}</p><p><strong>${lang === "en" ? "Visitor visa" : "Visa visiteur"} :</strong> ${esc(d.visit[lang])}</p><p>${d.procedureIds.map((id) => `<a href="${procedurePagePath(id)}">${esc(id)}</a>`).join(" · ")}</p></article>`).join("")}</section>`;
    const notice = `<p>${esc(PROOFS_PAGE_NOTICE[lang])}</p>`;
    const links = lang === "en"
      ? `<p><a href="/en/free-assessment">Free assessment</a> · <a href="${TRUST_PAGE_PATHS.en}">Proof and trust</a> · <a href="${PROOFS_PAGE_PATHS.fr}" hreflang="fr">Version française</a></p>`
      : `<p><a href="/#evaluation-multi">Évaluation gratuite</a> · <a href="${TRUST_PAGE_PATHS.fr}">Preuves et confiance</a> · <a href="/procedures">Procédures par pays</a> · <a href="${PROOFS_PAGE_PATHS.en}" hreflang="en">English version</a></p>`;
    return `<section aria-label="${lang === "en" ? "Our proofs" : "Nos preuves"}">${summary}${index}</section>${sections}${destinations}<section>${notice}${links}</section>`;
  }
  if (path === TRUST_PAGE_PATHS.fr || path === TRUST_PAGE_PATHS.en) {
    const lang = path === TRUST_PAGE_PATHS.en ? "en" : "fr";
    const ids = COMPANY_PROFILE.legalIdentifiers;
    const identity = lang === "en"
      ? `<h2>Verifiable legal identity</h2><p><strong>${esc(LEGAL_ENTITY)}</strong>, trade register (RCCM) ${esc(ids.registration)}, tax ID (NIU) ${esc(ids.taxpayerId)}. Offices in Yaoundé (Cameroon) and Ottawa (Canada). <a href="${esc(ids.registryPortalUrl)}" rel="noopener noreferrer">RCCM registry (OHADA)</a></p>`
      : `<h2>Identité légale vérifiable</h2><p><strong>${esc(LEGAL_ENTITY)}</strong>, RCCM ${esc(ids.registration)}, NIU ${esc(ids.taxpayerId)}. Bureaux à Yaoundé (Cameroun) et Ottawa (Canada). ${SINCE_STATEMENT_FR ? esc(SINCE_STATEMENT_FR) : ""} <a href="${esc(ids.registryPortalUrl)}" rel="noopener noreferrer">Registre RCCM (OHADA)</a></p>`;
    const method = `<h2>${lang === "en" ? "How we check every file" : "Notre méthode de vérification"}</h2><ul>${TRUST_METHOD_POINTS[lang].map((point) => `<li><strong>${esc(point.title)}</strong> — ${esc(point.text)}</li>`).join("")}</ul>`;
    const never = `<h2>${lang === "en" ? "What 3M never does" : "Ce que 3M ne fait jamais"}</h2><ul>${TRUST_NEVER_POINTS[lang].map((point) => `<li>${esc(point)}</li>`).join("")}</ul>`;
    const results = lang === "en"
      ? "<h2>Results and testimonials</h2><p>Results, testimonials and partner names are published only with the written consent of the people and organisations concerned.</p>"
      : "<h2>Résultats et témoignages</h2><p>Résultats, témoignages et noms de partenaires ne sont publiés qu'avec l'accord écrit des personnes et organisations concernées.</p>";
    const links = lang === "en"
      ? `<p><a href="/en/partners">Become a partner</a> · <a href="/en/verify-an-agency">Check an agency before paying</a> · <a href="${TRUST_PAGE_PATHS.fr}" hreflang="fr">Version française</a></p>`
      : `<p><a href="/partenaires">Devenir partenaire</a> · <a href="/verifier-une-agence">Vérifier une agence avant de payer</a> · <a href="/avis">Avis clients</a> · <a href="${TRUST_PAGE_PATHS.en}" hreflang="en">English version</a></p>`;
    return `<section aria-label="${lang === "en" ? "Proof and trust" : "Preuves et confiance"}">${identity}${method}${never}${results}${links}</section>`;
  }
  if (path === EN_FREE_ASSESSMENT_PATH) {
    return `<section aria-label="Free assessment"><h2>Free assessment, no account required</h2><p>${esc(EN_FREE_ASSESSMENT_SEO.lead)}</p><h2>What the form asks</h2><ol><li>Your project (work, study, visit or e-Visa), the destination country and your nationality.</li><li>Your contact details: email address and WhatsApp number, so an adviser can reply.</li><li>A few criteria matched to your project: occupation and experience for work, level and intended programme for study, status and purpose of the stay for a visit.</li><li>Useful documents, if you have them: an up-to-date CV for work, diplomas and transcripts for study. Files are checked by the team and never published.</li></ol><h2>What happens next</h2><p>You receive a reference number by email. An adviser reviews the information you declared, checks it against the official sources for your destination and replies with the procedure and the documents to prepare. You can then create a free, optional account to follow your file and upload documents securely.</p><p>No visa, admission or job is guaranteed: decisions belong to authorities, institutions and employers.</p><p><a href="/en/procedures">Procedures by destination</a> · <a href="/en/pricing">Fees</a> · <a href="/en/contact">Contact</a> · <a href="/#evaluation-multi" hreflang="fr">Version française</a></p></section>`;
  }
  if (path === "/universites-partenaires") {
    return `<section aria-label="Corridor d'admission"><h2>Demander une admission</h2><ol><li>Vous choisissez un établissement, un programme et une rentrée.</li><li>Un conseiller 3M vérifie vos pièces (authenticité, lisibilité, traductions).</li><li>3M dépose le dossier complet auprès de l'établissement et suit sa réponse.</li><li>Vous suivez chaque étape jusqu'au visa études.</li></ol><p>Demande possible sans compte. Aucune admission ni aucun visa n'est garanti : la décision appartient à l'établissement puis aux autorités.</p><h2>Higher-education institutions: become a partner</h2><p>Public and private universities and schools worldwide can ask 3M TRAVEL AGENCY (Yaoundé, Cameroon · Ottawa, Canada) to present their programmes to non-EU candidates from Central Africa and receive verified application files. Each institution is verified before any listing.</p><p><a href="/universites-partenaires#demande-partenariat">Demande de partenariat / Partnership request</a> · <a href="/etudes">Visa études</a></p></section>`;
  }
  if (path === UNIVERSITY_PAGE_PATHS.en) {
    return `<section aria-label="Higher-education institutions"><h2>Higher-education institutions: recruit in Central Africa with 3M</h2><p>Public and private universities, schools and institutes worldwide: 3M TRAVEL AGENCY, based in Yaoundé (Cameroon) with an office in Ottawa (Canada), presents your programmes to non-EU candidates and forwards verified files to you.</p><ul><li>Passport, diplomas, transcripts and language tests are checked for legibility, consistency and authenticity before any submission; translations are tracked and validated.</li><li>No mass applications: each candidate holds at most three active applications, chosen with an advisor, with written consent.</li><li>Your required documents are listed per programme, so each file arrives complete.</li><li>Follow-up up to enrolment and the study visa.</li></ul><h2>Our verification before any listing</h2><ol><li>You send the partnership request.</li><li>3M verifies the institution: official registration, accreditation, international admissions contact.</li><li>We agree in writing on the terms (programmes, intakes, documents required).</li><li>Your programmes and intakes are published on this page; candidates apply and 3M forwards complete files.</li></ol><h2>How a candidate's request works</h2><ol>${ADMISSION_CORRIDOR_STEPS.map((step) => `<li>${esc(step.en)}</li>`).join("")}</ol><p>A request does not make an institution a partner: your name only appears after written agreement. Admission decisions remain yours; no admission or visa is guaranteed.</p><p><a href="${UNIVERSITY_PAGE_PATHS.en}#${UNIVERSITY_PARTNERSHIP_FORM_ANCHOR}">Partnership request</a> · <a href="/en/partners">Employers and placement agencies</a> · <a href="${UNIVERSITY_PAGE_PATHS.fr}">Version française</a></p></section>`;
  }
  if (path === PUBLIC_JOB_OFFERS_PATH) {
    const offers = getPublicJobOffers();
    const list = offers.length
      ? `<ul>${offers.map(jobOfferCardHtml).join("")}</ul>`
      : `<p>Aucun poste ouvert pour le moment. De nouveaux postes sont publiés après vérification de chaque employeur. <a href="/?project=travail#evaluation-multi">Faites évaluer votre profil</a> : votre conseiller vous propose les postes qui vous correspondent dès leur ouverture.</p>`;
    return `<section aria-label="Postes ouverts"><h2>Postes ouverts</h2>${list}<p>Postuler est gratuit et se fait sans compte. Aucun employeur ni intermédiaire ne peut vous demander d'argent pour obtenir un poste.</p></section>`;
  }
  const jobOffer = jobOfferForPath(path);
  if (jobOffer) return jobOfferBodyHtml(jobOffer);
  if (path === "/pays") {
    const guides =Array.from(getCountryGuides().values()).sort((a, b) => a.name.localeCompare(b.name, "fr"));
    const list = guides.length
      ? `<ul>${guides.map((guide) => `<li><a href="${esc(guidePath(guide.slug))}">${esc(guide.name)}</a> — ${esc(guide.pathways.map((item) => PATHWAY_LABELS[item.pathway]).join(", "))}</li>`).join("")}</ul>`
      : `<p>Les premiers guides sont en cours de vérification. En attendant, consultez nos <a href="/procedures">procédures</a>, nos <a href="/evisas">e-Visas</a> et nos <a href="/ressources">ressources par pays</a>.</p>`;
    return `<section aria-label="Guides par pays"><h2>Pays disponibles</h2>${list}</section>`;
  }
  const guideSlug = guideSlugFromPath(path);
  if (guideSlug) {
    const guide = getCountryGuide(guideSlug);
    if (guide) return `<section aria-label="Guide ${esc(guide.name)}">${guideBodyHtml(guide)}</section>`;
    return `<section aria-label="Guide en cours de vérification"><p>Ce guide sera publié après vérification de son contenu. Voir les <a href="/pays">guides déjà disponibles</a>.</p></section>`;
  }
  const studyArticle = studyArticleForPath(path);
  if (studyArticle) {
    const steps = studyArticle.steps.map((step) => `<li>${esc(step)}</li>`).join("");
    const documents = studyArticle.documents.map((document) => `<li>${esc(document)}</li>`).join("");
    return `<article aria-label="Article études ${esc(studyArticle.country)}"><p>${esc(studyArticle.overview)}</p><h2>Le point de départ du projet</h2><p>${esc(studyArticle.focus)}</p><h2>Étapes de préparation</h2><ol>${steps}</ol><h2>Documents à anticiper</h2><ul>${documents}</ul><h2>Budget et vérification</h2><p>${esc(studyArticle.budget)}</p><p><a href="${esc(studyArticle.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(studyArticle.sourceLabel)}</a> · <a href="/blog">Retour aux ressources</a></p></article>`;
  }
  return "";
};

export function isPublicIndexablePath(url: string) {
  return Boolean(PUBLIC_PAGES[publicPath(url)]);
}

export function getIndexablePublicPaths() {
  const staticPaths = Object.entries(PUBLIC_PAGES)
    .filter(([, meta]) => !meta.noindex)
    .map(([path]) => path);
  // Une fiche regroupée sur une autre adresse (redirection 301) n'entre pas dans le plan du site.
  const destinationPaths = PUBLIC_DESTINATION_DETAILS
    .filter((detail) => !REDIRECTED_PROCEDURE_IDS.includes(detail.procedure.id))
    .map((detail) => `/procedures/${detail.procedure.id}`);
  const englishProcedurePaths = ENGLISH_PROCEDURE_ENTRIES.map((entry) => entry.enPath);
  const evisaPaths = evisasDatabaseComplete.map((entry) => `/evisa/${entry.id}`);
  const studyArticlePaths = studyDestinationArticles.map((entry) => `/blog/etudes/${entry.slug}`);
  // Uniquement les guides publiés : un pays sans fiche relue n'entre jamais dans le plan du site.
  const guidePaths = Array.from(getCountryGuides().keys()).sort().map((slug) => guidePath(slug));
  // Uniquement les offres publiées et encore ouvertes.
  const jobOfferPaths = getPublicJobOffers().map((offer) => offer.path);
  return staticPaths
    .concat(jobOfferPaths.filter((path) => staticPaths.indexOf(path) === -1))
    .concat(guidePaths.filter((path) => staticPaths.indexOf(path) === -1))
    .concat(destinationPaths.filter((path) => staticPaths.indexOf(path) === -1))
    .concat(englishProcedurePaths.filter((path) => staticPaths.indexOf(path) === -1))
    .concat(evisaPaths.filter((path) => staticPaths.indexOf(path) === -1))
    .concat(studyArticlePaths.filter((path) => staticPaths.indexOf(path) === -1));
}

export function composePublicPrerender(template: string, url: string) {
  const path = publicPath(url);
  const isEnPath = path === "/en" || path.startsWith("/en/");
  const studyArticle = studyArticleForPath(path);
  const blogArticle = studyArticle
    ? { title: `${studyArticle.seoTitle} | ${SITE}`, description: studyArticle.description, heading: studyArticle.title, lead: studyArticle.description }
    : undefined;
  const procedurePage = PUBLIC_PAGES[path] ? undefined : procedureMetaForPath(path) ?? procedureMetaForPathEn(path);
  const procedureDetail = procedurePage
    ? isEnPath
      ? (() => {
          const match = path.match(/^\/en\/(?:procedures|destinations)\/([^/]+)$/);
          const enSlug = match ? decodeURIComponent(match[1]) : "";
          const englishEntry = getEnglishProcedureByEnSlug(enSlug);
          return englishEntry ? getPublicDestinationDetail(englishEntry.frId) : undefined;
        })()
      : getPublicDestinationDetail(path.replace(/^\/(?:procedures|destinations)\//, ""))
    : undefined;
  const englishContentForPath = isEnPath && procedureDetail
    ? getEnglishProcedureByFrId(procedureDetail.procedure.id)
    : undefined;
  // Le nom anglais doit alimenter la FAQ en_US pour eviter qu'un nom de pays
  // francais (ex: "Allemagne") n'apparaisse dans un texte anglais.
  const faqProcedureInput = procedureDetail
    ? isEnPath && englishContentForPath
      ? { name: englishContentForPath.name, visaType: procedureDetail.procedure.visaType }
      : procedureDetail.procedure
    : undefined;
  const evisaPage = evisaMetaForPath(path);
  const resourceCountryMatch = path.match(/^\/ressources\/([^/]+)$/);
  let resourceCountryMeta: PublicMeta | undefined;
  if (resourceCountryMatch) {
    let slug = resourceCountryMatch[1];
    try { slug = decodeURIComponent(slug); } catch { /* keep */ }
    const resourcePage = getCountryResourcePage(slug);
    if (resourcePage) {
      const lead = countryResourceLead(resourcePage, "fr");
      resourceCountryMeta = {
        title: `Guides ${resourcePage.country} | ${SITE}`,
        description: lead,
        heading: `Guides ${resourcePage.country}`,
        lead,
      };
    }
  }
  const meta = PUBLIC_PAGES[path] ?? procedurePage ?? evisaPage ?? blogArticle ?? resourceCountryMeta ?? guideMetaForPath(path) ?? jobOfferMetaForPath(path);
  const jobOfferPage = jobOfferForPath(path);
  const isStudyArticle = Boolean(studyArticle);
  const socialType = isStudyArticle ? "article" : "website";
  const privatePath = /^\/(admin|mon-espace|mon-dossier|confirm-email|verify-email-link|verify-email|verify-email-sent|verify-application-email|confirm-email-change|login|panier|document-upload|mes-vols-favoris|flights|payment\/[^/]+|flight-booking\/[^/]+)(?:\/|$)/.test(path);
  const unknown = !meta && !privatePath;
  const current: PublicMeta = meta ?? {
    title: unknown ? `Page introuvable | ${SITE}` : SITE,
    description: unknown ? "La page demandée n’est pas disponible." : "Espace réservé, non indexé.",
    heading: unknown ? "Page introuvable" : "Espace réservé",
    lead: unknown ? "Vérifiez l’adresse ou revenez à l’accueil." : "Cette page nécessite une authentification et ne doit pas être indexée.",
    noindex: privatePath || unknown,
  };
  // Une variante courte de fiche procédure (/procedures/france) se déclare
  // toujours comme copie de l’identifiant officiel (/procedures/france-travail),
  // ou de la page conservée quand la fiche a été regroupée (luxembourg-travail → luxembourg).
  // Une offre dont le titre a changé garde sa référence : l'ancienne adresse se déclare copie de l'adresse actuelle.
  const canonicalPath = jobOfferPage
    ? jobOfferPage.path
    : !isEnPath && procedureDetail && /^\/(?:procedures|destinations)\//.test(path)
      ? procedurePagePath(procedureDetail.procedure.id)
      : path;
  const canonical = `${ORIGIN}${canonicalPath}`;
  // Fiches « formation & travail » : FAQ issue des données publiées (même source que la page affichée).
  const formationSlug = path.match(/^\/procedures\/([^/]+)$/)?.[1];
  const formationDestination = formationSlug && (FORMATION_PAGE_SLUGS as readonly string[]).includes(formationSlug) ? getDestination20(formationSlug) : undefined;
  const formationFaq = formationDestination ? getFormationFaqItems(formationDestination, DESTINATION_OFFICIAL_SOURCES[formationDestination.slug] ?? []) : undefined;
  // Fiche travail qui a absorbé l’ancienne fiche formation (/procedures/france → /procedures/france-travail) :
  // elle publie aussi son contenu propre et sa FAQ, comme la page affichée (FormationTravailHighlights).
  const mergedFormationSlug = !isEnPath && procedureDetail ? mergedFormationSlugForProcedure(procedureDetail.procedure.id) : undefined;
  const mergedFormationDestination = mergedFormationSlug ? getDestination20(mergedFormationSlug) : undefined;
  const mergedFormationFaq = mergedFormationDestination ? getFormationFaqItems(mergedFormationDestination, DESTINATION_OFFICIAL_SOURCES[mergedFormationDestination.slug] ?? []) : [];
  // Le chemin vient de l’URL demandée : le JSON-LD l’échappe déjà, pas les attributs HTML.
  const canonicalAttr = esc(canonical);
  const isAboutPage = path === "/about";
  const procedureMatch = path.match(/^\/(?:en\/)?(?:procedures|destinations)\/([^/]+)$/);
  let procedureImage: string | undefined;
  let procedureImageAlt = SOCIAL_IMAGE_ALT;
  if (procedureMatch) {
    let requestedId = procedureMatch[1];
    try {
      requestedId = decodeURIComponent(requestedId);
    } catch {
      // ignore
    }
    const procedure = getPublicDestinationDetail(requestedId)?.procedure
      ?? getPublicDestinationDetail(getEnglishProcedureByEnSlug(requestedId)?.frId ?? "")?.procedure;
    const catalogued = procedure ? getCataloguedDestinationImage(procedure.id) : getCataloguedDestinationImage(requestedId);
    if (catalogued) {
      procedureImage = catalogued.startsWith("http") ? catalogued : `${ORIGIN}${catalogued}`;
      procedureImageAlt = procedure
        ? `Illustration mobilité internationale pour ${procedure.name}`
        : SOCIAL_IMAGE_ALT;
    }
  }
  const serviceHeroPaths: Record<string, string> = {
    "/services": "mobilite",
    "/visa-etudes": "visa-etudes",
    "/etudes": "visa-etudes",
    "/visa-travail": "travail",
    "/travail": "travail",
    "/schengen": "schengen",
    "/tourisme": "hotels",
    "/cni-passeport": "cni",
    "/formation": "formations",
    "/afrique-centrale": "mobilite",
    "/canada": "immigration",
    "/ressources": "mobilite",
  };
  if (resourceCountryMatch) {
    let slug = resourceCountryMatch[1];
    try { slug = decodeURIComponent(slug); } catch { /* keep */ }
    const resourcePage = getCountryResourcePage(slug);
    const catalogued = resourcePage ? getCataloguedDestinationImage(resourcePage.visualSlug) : undefined;
    if (catalogued) {
      procedureImage = catalogued.startsWith("http") ? catalogued : `${ORIGIN}${catalogued}`;
      procedureImageAlt = resourcePage ? `Illustration mobilité pour ${resourcePage.country}` : SOCIAL_IMAGE_ALT;
    }
  }
  const serviceThemeId = serviceHeroPaths[path];
  const serviceVisual = serviceThemeId ? getServiceVisual(serviceThemeId) : null;
  const serviceImage = serviceVisual ? `${ORIGIN}${serviceVisual.desktop}` : undefined;

  const socialImage = isAboutPage
    ? FOUNDER.imageHd
    : procedureImage ?? serviceImage ?? DEFAULT_SOCIAL_IMAGE;
  const socialImageAlt = isAboutPage
    ? FOUNDER.imageAlt
    : procedureImage
      ? procedureImageAlt
      : serviceVisual?.alt ?? SOCIAL_IMAGE_ALT;
  const socialImageType = "image/jpeg";
  // Dimensions déclarées seulement quand on les connaît exactement (image par défaut
  // et photo du fondateur) ; pour les photos de pays, on laisse les réseaux les lire.
  const socialImageSize = socialImage === DEFAULT_SOCIAL_IMAGE ? { w: "1200", h: "630" } : isAboutPage ? { w: "1152", h: "864" } : null;
  const robot = current.noindex ? `<meta name="robots" content="noindex,follow" />` : `<meta name="robots" content="index,follow" />`;
  const breadcrumb = path !== "/" && !current.noindex ? {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Accueil", item: ORIGIN },
      { "@type": "ListItem", position: 2, name: current.heading, item: canonical },
    ],
  } : null;
  const article = (path === "/blog" || path.startsWith("/blog/")) && !current.noindex ? {
    "@type": "BlogPosting",
    headline: current.title,
    description: current.description,
    mainEntityOfPage: canonical,
    image: socialImage,
    author: { "@type": "Organization", name: "3M TRAVEL AGENCY", url: ORIGIN },
    publisher: { "@type": "Organization", name: "3M TRAVEL AGENCY", url: ORIGIN, logo: { "@type": "ImageObject", url: LOGO_URL, width: 512, height: 512 } },
    inLanguage: isEnPath ? "en" : "fr-FR",
  } : null;
  const founderPerson = {
    "@type": "Person",
    "@id": `${ORIGIN}/about#aureol-donfack`,
    name: FOUNDER.name,
    givenName: FOUNDER.givenName,
    familyName: FOUNDER.familyName,
    jobTitle: FOUNDER.jobTitle,
    image: [FOUNDER.imageHd, FOUNDER.imageJpg, FOUNDER.imageWebp, FOUNDER.imageSquare],
    url: FOUNDER.aboutUrl,
    mainEntityOfPage: FOUNDER.aboutUrl,
    description: FOUNDER.description,
    knowsAbout: [
      "mobilité internationale",
      "visas",
      "immigration",
      GROUP_LEGAL_NAME,
      BRAND_PUBLIC_NAME,
    ],
    worksFor: {
      "@type": "Organization",
      "@id": `${ORIGIN}/#organization`,
      name: FOUNDER.organization,
      legalName: FOUNDER.organization,
      alternateName: [FOUNDER.brand, FOUNDER.legalOperatingName],
      url: ORIGIN,
    },
    affiliation: {
      "@type": "Organization",
      "@id": `${ORIGIN}/#organization`,
      name: FOUNDER.organization,
    },
  };
  const organizationNode = {
    "@type": "Organization",
    "@id": `${ORIGIN}/#organization`,
    name: BRAND_PUBLIC_NAME,
    legalName: GROUP_LEGAL_NAME,
    alternateName: [...ORGANIZATION_ALTERNATE_NAMES],
    url: ORIGIN,
    logo: { "@type": "ImageObject", url: LOGO_URL, width: 512, height: 512 },
    image: LOGO_URL,
    description: current.description,
    identifier: [
      COMPANY_PROFILE.legalIdentifiers.registration,
      COMPANY_PROFILE.legalIdentifiers.taxpayerId,
    ],
    sameAs: ["https://www.facebook.com/3mtravelcm"],
    founder: { "@id": `${ORIGIN}/about#aureol-donfack` },
    employee: { "@id": `${ORIGIN}/about#aureol-donfack` },
    address: {
      "@type": "PostalAddress",
      addressLocality: "Yaoundé",
      addressCountry: "CM",
    },
  };
  const structuredData = jobOfferPage
    ? { ...jobPostingStructuredData(jobOfferPage, ORIGIN), "@context": "https://schema.org" }
    : path === "/" || path === "/en"
    ? { "@context": "https://schema.org", "@graph": [
        organizationNode,
        founderPerson,
        { "@type": "WebSite", "@id": `${ORIGIN}/#website`, name: BRAND_PUBLIC_NAME, alternateName: [...ORGANIZATION_ALTERNATE_NAMES], url: ORIGIN, description: current.description, publisher: { "@id": `${ORIGIN}/#organization` }, inLanguage: isEnPath ? "en" : "fr-FR" },
      ] }
    : isAboutPage
      ? { "@context": "https://schema.org", "@graph": [
          founderPerson,
          {
            ...organizationNode,
            name: GROUP_LEGAL_NAME,
            legalName: GROUP_LEGAL_NAME,
            alternateName: [BRAND_PUBLIC_NAME, COMPANY_PROFILE.legalName],
            description: FOUNDER.description,
          },
          { "@type": "AboutPage", "@id": `${ORIGIN}/about#webpage`, url: FOUNDER.aboutUrl, name: current.title, description: current.description, mainEntity: { "@id": `${ORIGIN}/about#aureol-donfack` }, about: { "@id": `${ORIGIN}/about#aureol-donfack` }, isPartOf: { "@id": `${ORIGIN}/#website` } },
          breadcrumb,
        ] }
    : path === PROOFS_PAGE_PATHS.fr || path === PROOFS_PAGE_PATHS.en
      ? { "@context": "https://schema.org", "@graph": [
          { "@type": "CollectionPage", "@id": `${canonical}#webpage`, url: canonical, name: current.title, description: current.description, inLanguage: path === PROOFS_PAGE_PATHS.en ? "en" : "fr-FR", isPartOf: { "@id": `${ORIGIN}/#website` }, mainEntity: { "@id": `${canonical}#gallery` } },
          { "@type": "ImageGallery", "@id": `${canonical}#gallery`, name: current.heading || current.title, image: PROOF_PHOTOS.map((p) => ({ "@type": "ImageObject", contentUrl: `${ORIGIN}${p.src}`, caption: path === PROOFS_PAGE_PATHS.en ? (p.captionEn || p.caption) : p.caption, ...(p.obtainedOn ? { dateCreated: p.obtainedOn } : {}) })) },
          breadcrumb,
        ] }
    : path === "/contact"
      ? { "@context": "https://schema.org", "@graph": [
          LOCAL_BUSINESS_STRUCTURED_DATA,
          { "@type": "ContactPage", "@id": `${canonical}#webpage`, url: canonical, name: current.title, description: current.description, inLanguage: "fr-FR", about: { "@id": LOCAL_BUSINESS_STRUCTURED_DATA["@id"] }, isPartOf: { "@id": `${ORIGIN}/#website` } },
          breadcrumb,
        ] }
    : SERVICE_PAGE_PATHS.includes(path)
      ? { "@context": "https://schema.org", "@graph": [
          LOCAL_BUSINESS_STRUCTURED_DATA,
          // Description de l'offre SANS prix, délai ni résultat : ces pages n'en promettent aucun.
          { "@type": "Service", "@id": `${canonical}#service`, name: current.heading || current.title, description: current.description, url: canonical, provider: { "@id": LOCAL_BUSINESS_STRUCTURED_DATA["@id"] }, areaServed: ["CM", "CA"] },
          breadcrumb,
        ] }
    : path === "/procedures"
      ? { "@context": "https://schema.org", "@graph": [
          { "@type": "FAQPage", mainEntity: PUBLIC_FAQ_ITEMS.map(({ question, answer }) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } })) },
          breadcrumb,
        ] }
    : path === "/politique-confidentialite"
      ? { "@context": "https://schema.org", "@graph": [
          {
            "@type": "WebPage",
            "@id": `${canonical}#webpage`,
            name: current.title,
            description: current.description,
            url: canonical,
            inLanguage: "fr-FR",
            isPartOf: { "@id": `${ORIGIN}/#website` },
            about: { "@id": `${ORIGIN}/#organization` },
            mainEntity: {
              "@type": "PrivacyPolicy",
              name: "Politique de confidentialité 3M TRAVEL AGENCY",
              text: current.lead,
              dateModified: "2026-10-14",
            },
          },
          breadcrumb,
        ] }
      : procedurePage && procedureDetail && faqProcedureInput
        ? { "@context": "https://schema.org", "@graph": [
            { "@type": "FAQPage", mainEntity: [...getProcedureFaqItems(faqProcedureInput, isEnPath ? "en" : "fr"), ...mergedFormationFaq].map(({ question, answer }) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } })) },
            LOCAL_BUSINESS_STRUCTURED_DATA,
            breadcrumb,
          ] }
        : formationFaq
          ? { "@context": "https://schema.org", "@graph": [
              { "@type": "FAQPage", mainEntity: formationFaq.map(({ question, answer }) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } })) },
              LOCAL_BUSINESS_STRUCTURED_DATA,
              breadcrumb,
            ] }
          : article
            ? { "@context": "https://schema.org", "@graph": [article, breadcrumb] }
            : breadcrumb;
  const structuredDataTag = structuredData ? `<script type="application/ld+json">${JSON.stringify(structuredData).replace(/</g, "\\u003c")}</script>` : "";
  const hreflangAlternatePath = HREFLANG_PAIRS[path];
  const hreflangTags = hreflangAlternatePath ? [
    `<link rel="alternate" hreflang="${isEnPath ? "en" : "fr"}" href="${canonical}" />`,
    `<link rel="alternate" hreflang="${isEnPath ? "fr" : "en"}" href="${ORIGIN}${hreflangAlternatePath}" />`,
    `<link rel="alternate" hreflang="x-default" href="${ORIGIN}${isEnPath ? hreflangAlternatePath : path}" />`,
  ] : [];
  const head = [
    `<title>${esc(current.title)}</title>`,
    `<meta name="description" content="${esc(current.description)}" />`,
    ...(current.keywords?.length ? [`<meta name="keywords" content="${esc(current.keywords.join(", "))}" />`] : []),
    robot,
    `<link rel="canonical" href="${canonicalAttr}" />`,
    ...hreflangTags,
    `<meta property="og:type" content="${isAboutPage ? "profile" : socialType}" />`,
    `<meta property="og:locale" content="${isEnPath ? "en_US" : "fr_FR"}" />`,
    `<meta property="og:site_name" content="${esc(SITE)}" />`,
    `<meta property="og:title" content="${esc(current.title)}" />`,
    `<meta property="og:description" content="${esc(current.description)}" />`,
    `<meta property="og:url" content="${canonicalAttr}" />`,
    `<meta property="og:image" content="${socialImage}" />`,
    `<meta property="og:image:alt" content="${esc(socialImageAlt)}" />`,
    `<meta property="og:image:type" content="${socialImageType}" />`,
    ...(socialImageSize ? [
      `<meta property="og:image:width" content="${socialImageSize.w}" />`,
      `<meta property="og:image:height" content="${socialImageSize.h}" />`,
    ] : []),
    ...(isAboutPage ? [
      `<meta property="profile:first_name" content="Aureol" />`,
      `<meta property="profile:last_name" content="DONFACK" />`,
      `<meta property="profile:username" content="Aureol DONFACK" />`,
    ] : []),
    ...(isStudyArticle ? [`<meta property="article:publisher" content="${esc(COMPANY_PROFILE.website)}" />`] : []),
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(current.title)}" />`,
    `<meta name="twitter:description" content="${esc(current.description)}" />`,
    `<meta name="twitter:url" content="${canonicalAttr}" />`,
    `<meta name="twitter:image" content="${socialImage}" />`,
    `<meta name="twitter:image:alt" content="${esc(socialImageAlt)}" />`,
    structuredDataTag,
  ].join("\n");
  const canadaFallback = path === "/canada" ? `<section aria-label="Parcours Canada"><h2>Évaluez votre score et construisez votre stratégie Canada</h2><p>Le parcours Canada commence par l’évaluation de votre profil et de votre score indicatif, avant d’explorer les programmes officiels.</p><ul><li>Entrée express et classement CRS</li><li>Candidats des provinces et voies régionales</li><li>Permis de travail, études, visite et famille</li></ul><p><a href="/evaluation?destination=canada">Faire évaluer mon profil Canada</a> · <a href="/canada/crs">Ouvrir la calculatrice CRS Canada</a> · <a href="/?project=travail&amp;destination=canada#evaluation-multi">Évaluation rapide protégée</a> · <a href="https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada.html" rel="noreferrer">Consulter les programmes IRCC</a> · <a href="/contact">Contacter 3M TRAVEL AGENCY</a></p></section>` : "";
  const procedureFallback = procedurePage && procedureDetail ? (() => {
    const { procedure, sources, consular } = procedureDetail;

    if (isEnPath && englishContentForPath) {
      // Texte rédigé en anglais quand il existe ; sinon la fiche française traduite par le dictionnaire, en omettant tout élément non traduit.
      const written = getEnglishContentByFrId(procedure.id);
      const englishSteps = written ? written.steps : procedure.steps.map((step) => toEnglish(step)).filter((step): step is string => Boolean(step));
      const englishDocuments = written
        ? written.requiredDocuments
        : procedure.requiredDocuments
          .map((category) => ({ category: toEnglish(category.category), documents: category.documents.map((doc) => toEnglish(doc)).filter((doc): doc is string => Boolean(doc)) }))
          .filter((category): category is { category: string; documents: string[] } => Boolean(category.category) && category.documents.length > 0);
      const englishDescription = written?.detailedDescription ?? toEnglish(procedure.detailedDescription ?? "") ?? toEnglish(procedure.description ?? "") ?? `Preparation steps, documents and official sources for a ${procedure.visaType === "etudes" ? "study" : procedure.visaType === "visiteur" ? "visitor" : "work"} project to ${englishContentForPath.name}.`;
      const steps = englishSteps.map((step) => `<li>${esc(step)}</li>`).join("");
      const documents = englishDocuments.map((category) => `<li><strong>${esc(category.category)}:</strong> ${category.documents.map(esc).join(", ")}</li>`).join("");
      const officialPortalEn = consular.officialPortalUrl && consular.verificationStatus === "verifie"
        ? `<p><a href="${esc(consular.officialPortalUrl)}" target="_blank" rel="noopener noreferrer">${esc(consular.officialPortalLabel || "Visit the official portal")}</a></p>`
        : `<p>The associated official portal is currently being verified. Do not send any payment or document to a third party without prior verification.</p>`;
      const faqSectionEn = `<section aria-labelledby="seo-procedure-faq"><h2 id="seo-procedure-faq">Frequently asked questions</h2><dl>${getProcedureFaqItems({ name: englishContentForPath.name, visaType: procedure.visaType }, "en").map((item) => `<div><dt>${esc(item.question)}</dt><dd>${esc(item.answer)}</dd></div>`).join("")}</dl></section>`;
      const projectQueryEn = procedure.visaType === "etudes" ? "etudes" : procedure.visaType === "visiteur" ? "tourisme" : "travail";
      return `<section aria-label="Procedure details"><h2>${esc(englishContentForPath.name)} procedure — preparing your file</h2><p>${esc(englishDescription)}</p>${steps ? `<h2>Preparation steps</h2><ol>${steps}</ol>` : ""}${documents ? `<h2>Documents to prepare</h2><ul>${documents}</ul>` : ""}${officialPortalEn}${faqSectionEn}<p>Legal identification: ${LEGAL}</p><p>Applicable requirements, timelines and decisions belong to the competent authorities and partners; they must be confirmed before any step.</p><p><a href="${EN_FREE_ASSESSMENT_PATH}?project=${projectQueryEn}&amp;destination=${encodeURIComponent(procedure.id)}#evaluation-multi">Start the free assessment</a> · <a href="/en/procedures">All procedures in English</a> · <a href="/en/contact">Contact 3M TRAVEL AGENCY</a> · <a href="${esc(englishContentForPath.frPath)}" hreflang="fr">Version française</a></p></section>`;
    }

    const institutionalSource = getInstitutionalProcedureSource(procedure.id);
    const projectQuery = procedure.visaType === "etudes" ? "etudes" : procedure.visaType === "visiteur" ? "tourisme" : "travail";
    const steps = procedure.steps.map((step) => `<li>${esc(step)}</li>`).join("");
    const documents = procedure.requiredDocuments.map((category) => `<li><strong>${esc(category.category)} :</strong> ${category.documents.map(esc).join(", ")}</li>`).join("");
    const guides = sources.map((source) => `<li><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.title)}</a></li>`).join("");
    const primaryGuide = procedure.pdfUrl && !sources.some((source) => source.url === procedure.pdfUrl)
      ? `<li><a href="${esc(procedure.pdfUrl)}" target="_blank" rel="noopener noreferrer">Guide de préparation associé</a></li>`
      : "";
    const officialPortal = consular.officialPortalUrl && consular.verificationStatus === "verifie"
      ? `<p><a href="${esc(consular.officialPortalUrl)}" target="_blank" rel="noopener noreferrer">${esc(consular.officialPortalLabel || "Consulter le portail institutionnel")}</a></p>`
      : `<p>Le portail institutionnel associé est en cours de vérification. Ne transmettez aucun paiement ou document à un tiers sans contrôle préalable.</p>`;
    const institutionalSection = institutionalSource ? `<h2>Repères institutionnels</h2>${institutionalSource.preparationPoints.length ? `<ul>${institutionalSource.preparationPoints.map((point) => `<li>${esc(point)}</li>`).join("")}</ul>` : ""}<p>${esc(institutionalSource.caveat)}</p><p><a href="${esc(institutionalSource.officialUrl)}" target="_blank" rel="noopener noreferrer">${esc(institutionalSource.sourceTitle)}</a> · Dernière vérification de la source : ${esc(institutionalSource.consultedOn)}.</p>` : "";
    const formation = mergedFormationDestination;
    const formationSection = formation
      ? `<section aria-label="Formation et travail qualifié"><h2>Formation et travail qualifié — ${esc(formation.name)}</h2><p>${esc(formation.dispositif)}</p><ul><li><strong>Secteurs porteurs :</strong> ${esc(formation.secteurs.join(", "))}</li><li><strong>Visa / dispositif :</strong> ${esc(formation.visa)}</li>${formation.langue ? `<li><strong>Langue :</strong> ${esc(formation.langue)}</li>` : ""}</ul>${formation.etapesCles ? `<h3>Étapes clés</h3><p>${esc(formation.etapesCles)}</p>` : ""}${formation.pointFort ? `<p><strong>Point fort — </strong>${esc(formation.pointFort)}</p>` : ""}${formation.pointVigilance ? `<p><strong>Point de vigilance — </strong>${esc(formation.pointVigilance)}</p>` : ""}</section>`
      : "";
    const faqSection = `<section aria-labelledby="seo-procedure-faq"><h2 id="seo-procedure-faq">Questions fréquentes</h2><dl>${[...getProcedureFaqItems(procedure), ...mergedFormationFaq].map((item) => `<div><dt>${esc(item.question)}</dt><dd>${esc(item.answer)}</dd></div>`).join("")}</dl></section>`;
    return `<section aria-label="Détails de la procédure"><h2>Procédure ${esc(procedure.name)} — préparer votre dossier</h2><p>${esc(procedure.detailedDescription)}</p><h2>Étapes de préparation</h2><ol>${steps}</ol><h2>Documents à préparer</h2><ul>${documents}</ul>${formationSection}${institutionalSection}<h2>Guides et sources associés</h2>${guides || primaryGuide ? `<ul>${primaryGuide}${guides}</ul>` : "<p>Le guide détaillé est en cours de consolidation ; consultez le portail institutionnel lorsqu’il est vérifié.</p>"}${officialPortal}${faqSection}<p>Identification légale : ${LEGAL}</p><p>Les exigences applicables, les délais et les décisions relèvent des autorités et partenaires compétents ; ils sont à confirmer avant toute démarche.</p><p><a href="/?project=${projectQuery}&amp;destination=${encodeURIComponent(procedure.id)}#evaluation-multi">Commencer l’évaluation protégée</a> · <a href="/procedures">Retourner à l’annuaire</a> · <a href="/contact">Contacter 3M TRAVEL AGENCY</a></p></section>`;
  })() : "";
  const procedureFaqFallback = path === "/procedures" ? `<section aria-labelledby="seo-procedures-faq"><h2 id="seo-procedures-faq">Questions fréquentes</h2><dl>${PUBLIC_FAQ_ITEMS.map((item) => `<div><dt>${esc(item.question)}</dt><dd>${esc(item.answer)}</dd></div>`).join("")}</dl></section><p>Identification légale : ${LEGAL}</p>` : "";
  const routeContent = routeSpecificPrerender(path);
  // Texte visible de la page, capturé à la compilation (scripts/make-prerender-snapshots.mjs) pour les robots sans JavaScript.
  const snapshotHtml = PRERENDER_SNAPSHOTS[path];
  const snapshotSection = snapshotHtml ? `<section aria-label="Contenu de la page" data-prerender-snapshot="true">${snapshotHtml}</section>` : "";
  const transparencySection = isEnPath
    ? `<section aria-label="Transparency notes"><h2>Verifiable information before any step</h2><ul><li>Required documents and information are confirmed based on destination and procedure.</li><li>Decisions by employers, partner agencies and competent authorities are not guaranteed by 3M TRAVEL AGENCY.</li><li>Sensitive actions are controlled by an authorized person.</li></ul></section>`
    : `<section aria-label="Repères de transparence"><h2>Informations vérifiables avant toute démarche</h2><ul><li>Les documents et informations à fournir sont confirmés selon la destination et la procédure.</li><li>Les décisions d’employeurs, d’agences partenaires et d’autorités compétentes ne sont pas garanties par 3M TRAVEL AGENCY.</li><li>Les actions sensibles sont contrôlées par une personne habilitée.</li></ul></section>`;
  const body = `<main class="seo-prerender" data-prerendered="true"><h1>${esc(current.heading)}</h1><p>${esc(current.lead)}</p>${routeContent}${canadaFallback}${procedureFallback}${procedureFaqFallback}${snapshotSection}${transparencySection}</main>`;
  let html = template
    .replace(/<title>[\s\S]*?<\/title>\s*/i, "")
    .replace(/<meta\s+name="description"[^>]*>\s*/i, "")
    .replace(/<meta\s+name="keywords"[^>]*>\s*/i, "")
    .replace(/<meta\s+name="robots"[^>]*>\s*/i, "")
    .replace(/<link\s+rel="canonical"[^>]*>\s*/i, "")
    .replace(/<meta\s+property="og:[^"]+"[^>]*>\s*/gi, "")
    .replace(/<meta\s+name="twitter:[^"]+"[^>]*>\s*/gi, "");
  // Les images du héros ne servent qu'à l'accueil : ailleurs, les précharger gaspille 30 à 83 Ko en priorité haute
  // et concurrence l'image réellement affichée par la page.
  if (path !== "/") html = html.replace(/<link\s+rel="preload"\s+as="image"\s+href="\/photos-accueil\/[^"]*"[^>]*>\s*/gi, "");
  html = html.replace("</head>", () => `${head}\n</head>`);
  html = html.replace("<!--prerender-app-->", () => body);
  // Les pages anglaises déclarent leur langue dès le HTML serveur (lecteurs d'écran, moteurs de recherche sans JavaScript).
  if (isEnPath) html = html.replace(/<html(\s+[^>]*?)?\slang="[^"]*"/i, (_match, before = "") => `<html${before} lang="en"`);
  return { html, status: unknown ? 404 : 200, noindex: Boolean(current.noindex) };
}
