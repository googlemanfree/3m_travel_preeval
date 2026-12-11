/**
 * Adresses anglaises des fiches de procédure : /en/procedures/<pays>-<type>.
 *
 * Chaque fiche française servie par CountryDetailPage a sa version anglaise. Le texte rédigé en anglais
 * (client/src/data/procedures107English.ts) est utilisé quand il existe ; sinon la page affiche la fiche
 * française traduite par le dictionnaire du site (client/src/i18n/frToEn.json), forcé en anglais sur toute adresse /en.
 * Une fiche n'obtient une adresse anglaise (et donc une balise hreflang et une entrée du plan du site) que si son pays
 * figure ci-dessous : jamais de nom de pays deviné.
 */

/** Segment pays de l'identifiant français → segment anglais de l'adresse et nom anglais affiché. */
export const ENGLISH_PROCEDURE_COUNTRIES: Record<string, { slug: string; name: string }> = {
  albanie: { slug: "albania", name: "Albania" },
  allemagne: { slug: "germany", name: "Germany" },
  australie: { slug: "australia", name: "Australia" },
  autriche: { slug: "austria", name: "Austria" },
  bahrein: { slug: "bahrain", name: "Bahrain" },
  belgique: { slug: "belgium", name: "Belgium" },
  bulgarie: { slug: "bulgaria", name: "Bulgaria" },
  cambodge: { slug: "cambodia", name: "Cambodia" },
  canada: { slug: "canada", name: "Canada" },
  chypre: { slug: "cyprus", name: "Cyprus" },
  croatie: { slug: "croatia", name: "Croatia" },
  danemark: { slug: "denmark", name: "Denmark" },
  djibouti: { slug: "djibouti", name: "Djibouti" },
  dubai: { slug: "dubai", name: "Dubai (UAE)" },
  egypte: { slug: "egypt", name: "Egypt" },
  espagne: { slug: "spain", name: "Spain" },
  estonie: { slug: "estonia", name: "Estonia" },
  "etats-unis": { slug: "united-states", name: "United States" },
  ethiopie: { slug: "ethiopia", name: "Ethiopia" },
  finlande: { slug: "finland", name: "Finland" },
  france: { slug: "france", name: "France" },
  gabon: { slug: "gabon", name: "Gabon" },
  grece: { slug: "greece", name: "Greece" },
  hongrie: { slug: "hungary", name: "Hungary" },
  inde: { slug: "india", name: "India" },
  irlande: { slug: "ireland", name: "Ireland" },
  islande: { slug: "iceland", name: "Iceland" },
  italie: { slug: "italy", name: "Italy" },
  kenya: { slug: "kenya", name: "Kenya" },
  lettonie: { slug: "latvia", name: "Latvia" },
  liechtenstein: { slug: "liechtenstein", name: "Liechtenstein" },
  lituanie: { slug: "lithuania", name: "Lithuania" },
  luxembourg: { slug: "luxembourg", name: "Luxembourg" },
  malaisie: { slug: "malaysia", name: "Malaysia" },
  malte: { slug: "malta", name: "Malta" },
  maroc: { slug: "morocco", name: "Morocco" },
  maurice: { slug: "mauritius", name: "Mauritius" },
  norvege: { slug: "norway", name: "Norway" },
  "nouvelle-zelande": { slug: "new-zealand", name: "New Zealand" },
  oman: { slug: "oman", name: "Oman" },
  ouganda: { slug: "uganda", name: "Uganda" },
  "pays-bas": { slug: "netherlands", name: "Netherlands" },
  pologne: { slug: "poland", name: "Poland" },
  portugal: { slug: "portugal", name: "Portugal" },
  qatar: { slug: "qatar", name: "Qatar" },
  "republique-tcheque": { slug: "czech-republic", name: "Czech Republic" },
  roumanie: { slug: "romania", name: "Romania" },
  "royaume-uni": { slug: "united-kingdom", name: "United Kingdom" },
  rwanda: { slug: "rwanda", name: "Rwanda" },
  senegal: { slug: "senegal", name: "Senegal" },
  slovaquie: { slug: "slovakia", name: "Slovakia" },
  slovenie: { slug: "slovenia", name: "Slovenia" },
  srilanka: { slug: "sri-lanka", name: "Sri Lanka" },
  suede: { slug: "sweden", name: "Sweden" },
  suisse: { slug: "switzerland", name: "Switzerland" },
  tanzanie: { slug: "tanzania", name: "Tanzania" },
  turquie: { slug: "turkey", name: "Türkiye" },
  vietnam: { slug: "vietnam", name: "Vietnam" },
};

/** Suffixe du type de procédure (identifiant français → adresse anglaise). */
const TYPE_SUFFIXES: Record<string, string> = { travail: "work", etudes: "study", visiteur: "visitor", evisa: "evisa" };

/** Découpe « royaume-uni-travail » en { pays: "royaume-uni", type: "travail" }. */
function splitFrId(frId: string): { country: string; type: string } | null {
  const match = /^(.+)-(travail|etudes|visiteur|evisa)$/.exec(frId);
  return match ? { country: match[1], type: match[2] } : null;
}

/** Adresse anglaise d'une fiche (segment après /en/procedures/), ou null si le pays n'a pas de nom anglais connu. */
export function englishProcedureSlug(frId: string): string | null {
  const parts = splitFrId(frId);
  if (!parts) return null;
  const country = ENGLISH_PROCEDURE_COUNTRIES[parts.country];
  return country ? `${country.slug}-${TYPE_SUFFIXES[parts.type]}` : null;
}

/** Nom anglais du pays d'une fiche, ou null. */
export function englishProcedureCountryName(frId: string): string | null {
  const parts = splitFrId(frId);
  return parts ? ENGLISH_PROCEDURE_COUNTRIES[parts.country]?.name ?? null : null;
}

/** Identifiant français à partir de l'adresse anglaise, parmi les identifiants donnés. */
export function frIdFromEnglishSlug(enSlug: string, frIds: readonly string[]): string | null {
  return frIds.find((frId) => englishProcedureSlug(frId) === enSlug) ?? null;
}

/** Évaluation gratuite en anglais : même formulaire que l'accueil, interface anglaise. */
export const EN_FREE_ASSESSMENT_PATH = "/en/free-assessment";
export const EN_FREE_ASSESSMENT_SEO = {
  title: "Free assessment of your project | 3M TRAVEL AGENCY",
  description: "Free assessment for a work, study or visitor project abroad, sent without an account. An adviser replies within 24 working hours.",
  heading: "Assess your project before you go further",
  lead: "Tell us your goal (work, study or tourism): a 3M adviser points you to the right procedure and the documents you need. Indicative reply time: within 24 working hours. A free, optional account then lets you follow your file.",
} as const;

/** Lien « évaluation gratuite » d'une page anglaise, avec le projet et la destination pré-remplis. */
export function englishAssessmentHref(project?: string, destination?: string): string {
  const params = new URLSearchParams();
  if (project) params.set("project", project);
  if (destination) params.set("destination", destination);
  const query = params.toString();
  return `${EN_FREE_ASSESSMENT_PATH}${query ? `?${query}` : ""}#evaluation-multi`;
}

/** Identifiant français déduit d'une adresse anglaise (« united-kingdom-work » → « royaume-uni-travail »), sans charger le catalogue. */
export function frIdForEnglishSlug(enSlug: string): string | null {
  const match = /^(.+)-(work|study|visitor|evisa)$/.exec(enSlug);
  if (!match) return null;
  const country = Object.entries(ENGLISH_PROCEDURE_COUNTRIES).find(([, value]) => value.slug === match[1])?.[0];
  const type = Object.entries(TYPE_SUFFIXES).find(([, value]) => value === match[2])?.[0];
  return country && type ? `${country}-${type}` : null;
}
