import { foldCountryKey } from "@shared/schengenMembers";

export type ProofCategory = "visas" | "etudes" | "immigration" | "placements";

/** Accord écrit du client pour publier ce cas : référence de la preuve conservée par l'agence et date de l'accord. */
export type ProofConsent = { proofRef: string; date: string };

export type ProofPhoto = {
  src: string;
  alt: string;
  caption: string;
  /** Versions anglaises (page EN) ; à défaut, le texte français est affiché. */
  altEn?: string;
  captionEn?: string;
  category: ProofCategory;
  /** Pays de destination du document (nom français, ex. « Canada »), lu sur le document lui-même : sert au filtre par pays. */
  country?: string;
  kind?: "proof" | "context";
  /** Date de l'obtention du document (AAAA-MM-JJ). Obligatoire pour publier. */
  obtainedOn?: string;
  /** Preuve du consentement du client. Obligatoire pour publier. */
  consent?: ProofConsent;
};

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const isRealDate = (value: string | undefined) => Boolean(value && ISO_DAY.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)));

/**
 * Un cas n'est publié que s'il est DATÉ et que le consentement du client est PROUVÉ (référence + date), jamais avec une légende générique.
 * Les images non conformes restent dans l'archive (aucune suppression) mais ne sont plus affichées, jusqu'à validation.
 */
export function isPublishableProof(photo: ProofPhoto, today: Date = new Date()): boolean {
  if (!isRealDate(photo.obtainedOn) || !photo.consent || !photo.consent.proofRef.trim() || !isRealDate(photo.consent.date)) return false;
  if (new Date(`${photo.obtainedOn}T00:00:00Z`).getTime() > today.getTime()) return false; // date future : invalide
  return photo.caption.trim().length >= 20; // pas de légende vide ou de simple mot-clé
}

/** Ne garde que les cas publiables, sans doublon (même fichier, ou même légende normalisée dans la même catégorie). */
export function publishableProofs(photos: readonly ProofPhoto[], today: Date = new Date()): ProofPhoto[] {
  const seen = new Set<string>();
  const normalise = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  return photos.filter((photo) => {
    if (!isPublishableProof(photo, today)) return false;
    const keys = [`src:${photo.src}`, `caption:${photo.category}:${normalise(photo.caption)}`];
    if (keys.some((key) => seen.has(key))) return false;
    keys.forEach((key) => seen.add(key));
    return true;
  });
}

/** Texte alternatif et légende dans la langue de la page (repli sur le français). */
export function proofText(photo: ProofPhoto, lang: "fr" | "en" = "fr"): { alt: string; caption: string } {
  if (lang === "en") return { alt: photo.altEn ?? photo.alt, caption: photo.captionEn ?? photo.caption };
  return { alt: photo.alt, caption: photo.caption };
}

export const PROOF_CATEGORY_LABELS: Record<ProofCategory, { fr: string; en: string }> = {
  visas: { fr: "Visas", en: "Visas" },
  etudes: { fr: "Études", en: "Studies" },
  immigration: { fr: "Immigration", en: "Immigration" },
  placements: { fr: "Placements", en: "Placements" },
};

/**
 * Lettres IRCC « demande de passeport » (résidence temporaire) reçues le 2026-12-11 : accord des candidats confirmé par la
 * direction 3M le même jour. Seuls le nom, l'IUC, le numéro de demande et les codes-barres sont recouverts par le logo 3M ;
 * la date, le texte et le numéro de formulaire sont laissés tels quels (aucune retouche du contenu).
 */
const CONSENT_IRCC_PASSPORT_LETTERS_2026: ProofConsent = {
  proofRef: "Accord des candidats confirmé par écrit par la direction 3M (AUREOL), lot lettres IRCC du 2026-12-11",
  date: "2026-12-11",
};

/**
 * ARCHIVE des documents reçus : rien n'y est supprimé. Pour publier un cas, renseigner `obtainedOn` (date) et `consent`
 * (référence de la preuve du consentement + date), et remplacer la légende par une description précise du cas.
 * Toutes les informations personnelles de ces images (noms, numéros, MRZ, dates, codes-barres, signataire) sont masquées avant publication.
 */
export const PROOF_PHOTO_ARCHIVE: ProofPhoto[] = [
  {
    src: "/proof-photos/lettre-passeport-ircc-2026-10-12.webp",
    alt: "Lettre IRCC du 12 octobre 2026 demandant le passeport pour finaliser une demande de résidence temporaire ; informations personnelles masquées (nom, IUC, numéro de demande, codes-barres) par le logo 3M",
    altEn: "IRCC letter dated October 12, 2026 requesting the passport to finalise a temporary residence application; name, UCI, application number and barcodes hidden by the 3M logo",
    caption: "Canada — résidence temporaire : lettre IRCC de demande de passeport du 12 octobre 2026",
    captionEn: "Canada — temporary residence: IRCC passport request letter of October 12, 2026",
    category: "visas",
    country: "Canada",
    obtainedOn: "2026-10-12",
    consent: CONSENT_IRCC_PASSPORT_LETTERS_2026,
  },
  {
    src: "/proof-photos/lettre-passeport-ircc-2026-06-06.webp",
    alt: "Lettre IRCC du 6 juin 2026 demandant le passeport pour finaliser une demande de résidence temporaire ; informations personnelles masquées (nom, IUC, numéro de demande, codes-barres) par le logo 3M",
    altEn: "IRCC letter dated June 6, 2026 requesting the passport to finalise a temporary residence application; name, UCI, application number and barcodes hidden by the 3M logo",
    caption: "Canada — résidence temporaire : lettre IRCC de demande de passeport du 6 juin 2026",
    captionEn: "Canada — temporary residence: IRCC passport request letter of June 6, 2026",
    category: "visas",
    country: "Canada",
    obtainedOn: "2026-06-06",
    consent: CONSENT_IRCC_PASSPORT_LETTERS_2026,
  },
  {
    src: "/proof-photos/lettre-passeport-ircc-2026-05-27.webp",
    alt: "Lettre IRCC du 27 mai 2026 demandant le passeport pour finaliser une demande de résidence temporaire ; informations personnelles masquées (nom, IUC, numéro de demande, codes-barres) par le logo 3M",
    altEn: "IRCC letter dated May 27, 2026 requesting the passport to finalise a temporary residence application; name, UCI, application number and barcodes hidden by the 3M logo",
    caption: "Canada — résidence temporaire : lettre IRCC de demande de passeport du 27 mai 2026",
    captionEn: "Canada — temporary residence: IRCC passport request letter of May 27, 2026",
    category: "visas",
    country: "Canada",
    obtainedOn: "2026-05-27",
    consent: CONSENT_IRCC_PASSPORT_LETTERS_2026,
  },
  {
    src: "/proof-photos/lettre-passeport-ircc-2026-05-05.webp",
    alt: "Lettre IRCC du 5 mai 2026 demandant le passeport pour finaliser une demande de résidence temporaire ; informations personnelles masquées (nom, IUC, numéro de demande, codes-barres) par le logo 3M",
    altEn: "IRCC letter dated May 5, 2026 requesting the passport to finalise a temporary residence application; name, UCI, application number and barcodes hidden by the 3M logo",
    caption: "Canada — résidence temporaire : lettre IRCC de demande de passeport du 5 mai 2026",
    captionEn: "Canada — temporary residence: IRCC passport request letter of May 5, 2026",
    category: "visas",
    country: "Canada",
    obtainedOn: "2026-05-05",
    consent: CONSENT_IRCC_PASSPORT_LETTERS_2026,
  },
  {
    src: "/proof-photos/lettre-passeport-ircc-2026-03-09.webp",
    alt: "Lettre IRCC du 9 mars 2026 demandant le passeport pour finaliser une demande de résidence temporaire ; informations personnelles masquées (nom, IUC, numéro de demande, codes-barres) par le logo 3M",
    altEn: "IRCC letter dated March 9, 2026 requesting the passport to finalise a temporary residence application; name, UCI, application number and barcodes hidden by the 3M logo",
    caption: "Canada — résidence temporaire : lettre IRCC de demande de passeport du 9 mars 2026",
    captionEn: "Canada — temporary residence: IRCC passport request letter of March 9, 2026",
    category: "visas",
    country: "Canada",
    obtainedOn: "2026-03-09",
    consent: CONSENT_IRCC_PASSPORT_LETTERS_2026,
  },
  {
    src: "/proof-photos/lettre-passeport-ircc-2026-02-09.webp",
    alt: "Lettre IRCC du 9 février 2026 demandant le passeport pour finaliser une demande de résidence temporaire ; informations personnelles masquées (nom, IUC, numéro de demande, codes-barres) par le logo 3M",
    altEn: "IRCC letter dated February 9, 2026 requesting the passport to finalise a temporary residence application; name, UCI, application number and barcodes hidden by the 3M logo",
    caption: "Canada — résidence temporaire : lettre IRCC de demande de passeport du 9 février 2026",
    captionEn: "Canada — temporary residence: IRCC passport request letter of February 9, 2026",
    category: "visas",
    country: "Canada",
    obtainedOn: "2026-02-09",
    consent: CONSENT_IRCC_PASSPORT_LETTERS_2026,
  },
  {
    src: "/proof-photos/proof-visa-france-1.jpg",
    alt: "Parcours d’études / mobilité France présenté sans donnée personnelle identifiable",
    caption: "Parcours études — préparation et suivi du dossier académique (extrait masqué)",
    category: "etudes",
    country: "France",
  },
  {
    src: "/proof-photos/proof-express-entry-letter-1.jpg",
    alt: "Document de parcours d’immigration Canada avec les informations personnelles masquées",
    caption: "Immigration — exemple de document de parcours traité avec données masquées",
    category: "immigration",
    country: "Canada",
  },
  {
    src: "/proof-photos/proof-letter-1.jpg",
    alt: "Lettre de confirmation IRCC — résidence permanente Canada, informations personnelles masquées",
    caption: "Confirmation officielle IRCC — traitement de résidence permanente",
    category: "immigration",
    country: "Canada",
  },
  {
    src: "/proof-photos/proof-pr-letters-passports-1.jpg",
    alt: "Confirmations de résidence permanente et passeports de clients, informations personnelles masquées",
    caption: "Dossiers de résidence permanente Canada traités par 3M TRAVEL AGENCY",
    category: "immigration",
    country: "Canada",
  },
  {
    src: "/proof-photos/proof-visas-2x2-1.jpg",
    alt: "Visas Canada approuvés dans des passeports de clients, informations personnelles masquées",
    caption: "Visas Canada obtenus par des candidats accompagnés depuis Yaoundé",
    category: "visas",
    country: "Canada",
  },
  {
    src: "/proof-photos/proof-china-visa-1.jpg",
    alt: "Visa Chine approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Visa de travail Chine obtenu grâce à l'accompagnement 3M TRAVEL AGENCY",
    category: "visas",
    country: "Chine",
  },
  {
    src: "/proof-photos/proof-china-visa-2.jpg",
    alt: "Visa Chine approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Dossier de visa Chine traité et validé pour un candidat camerounais",
    category: "visas",
    country: "Chine",
  },
  {
    src: "/proof-photos/proof-canada-visa-1.jpg",
    alt: "Visa Canada approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Visa de résident permanent Canada obtenu par un candidat accompagné",
    category: "visas",
    country: "Canada",
  },
  {
    src: "/proof-photos/proof-china-visa-3.jpg",
    alt: "Visa Chine approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Visa Chine délivré à Yaoundé pour un candidat suivi par 3M TRAVEL AGENCY",
    category: "visas",
    country: "Chine",
  },
  {
    src: "/proof-photos/proof-china-visa-4.jpg",
    alt: "Visa Chine approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Nouveau dossier de visa Chine mené à terme depuis Yaoundé",
    category: "visas",
    country: "Chine",
  },
  {
    src: "/proof-photos/proof-china-visa-5.jpg",
    alt: "Visa Chine approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Visa Chine obtenu par un candidat accompagné par 3M TRAVEL AGENCY",
    category: "visas",
    country: "Chine",
  },
  {
    src: "/proof-photos/proof-schengen-visa-1.jpg",
    alt: "Visa Schengen (Lituanie) approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Visa Schengen obtenu pour un candidat accompagné par 3M TRAVEL AGENCY",
    category: "visas",
    country: "Lituanie",
  },
  {
    src: "/proof-photos/proof-schengen-visa-2.jpg",
    alt: "Visa Schengen (Lituanie) approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Dossier de visa Schengen traité et validé depuis Yaoundé",
    category: "visas",
    country: "Lituanie",
  },
  {
    src: "/proof-photos/proof-schengen-visa-3.jpg",
    alt: "Visa Schengen (Lituanie) approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Visa Schengen pour travail saisonnier obtenu par un candidat suivi par 3M TRAVEL AGENCY",
    category: "visas",
    country: "Lituanie",
  },
  {
    src: "/proof-photos/proof-schengen-visa-4.jpg",
    alt: "Visa Schengen (Lituanie) approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Nouveau dossier de visa Schengen mené à terme depuis Yaoundé",
    category: "visas",
    country: "Lituanie",
  },
  {
    src: "/proof-photos/proof-schengen-visa-5.jpg",
    alt: "Visa Schengen (Lituanie) approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Visa Schengen délivré à un candidat accompagné de bout en bout par 3M TRAVEL AGENCY",
    category: "visas",
    country: "Lituanie",
  },
  {
    src: "/proof-photos/proof-visa-espagne-1.jpg",
    alt: "Visa Schengen Espagne approuvé, informations personnelles masquées",
    caption: "Visa Schengen Espagne obtenu pour un candidat accompagné par 3M TRAVEL AGENCY",
    category: "visas",
    country: "Espagne",
  },
  {
    src: "/proof-photos/proof-visa-france-2.jpg",
    alt: "Visa Schengen France (visite familiale) approuvé, informations personnelles masquées",
    caption: "Visa Schengen France — visite familiale — dossier traité par 3M TRAVEL AGENCY",
    category: "visas",
    country: "France",
  },
  {
    src: "/proof-photos/proof-visa-france-3.jpg",
    alt: "Visa Schengen France (tourisme) approuvé, informations personnelles masquées",
    caption: "Nouveau visa Schengen France mené à terme depuis Yaoundé",
    category: "visas",
    country: "France",
  },
];

/** Cas publiés sur le site : datés, avec consentement prouvé, sans doublon (voir `publishableProofs`). */
export const PROOF_PHOTOS: ProofPhoto[] = publishableProofs(PROOF_PHOTO_ARCHIVE);

export type ProofFilter = "all" | ProofCategory;

export const PROOF_COLLAPSED_COUNT = 6;

/** « all » ou un nom de pays (comparaison sans accents ni casse). */
export type ProofCountryFilter = "all" | string;

const sameCountry = (photo: ProofPhoto, country: string) => Boolean(photo.country) && foldCountryKey(photo.country) === foldCountryKey(country);

export function filterProofPhotos(photos: readonly ProofPhoto[], filter: ProofFilter, country: ProofCountryFilter = "all"): ProofPhoto[] {
  return photos.filter((photo) => (filter === "all" || photo.category === filter) && (country === "all" || sameCountry(photo, country)));
}

/**
 * Restreint aux preuves des pays donnés (fiche pays, page Canada, page Schengen) : une lettre IRCC ne doit jamais illustrer
 * une fiche Allemagne ou Australie. Sans liste, toutes les preuves sont gardées. Une preuve sans pays n'est jamais retenue.
 */
export function proofsForCountries(photos: readonly ProofPhoto[], countries?: readonly string[] | null): ProofPhoto[] {
  if (!countries) return [...photos];
  const keys = new Set(countries.map(foldCountryKey).filter(Boolean));
  return photos.filter((photo) => photo.country && keys.has(foldCountryKey(photo.country)));
}

/** Effectifs par pays, du plus fourni au moins fourni (puis ordre alphabétique) ; les pays sans preuve n'apparaissent pas. */
export function proofCountryCounts(photos: readonly ProofPhoto[], lang: "fr" | "en" = "fr"): Array<{ country: ProofCountryFilter; label: string; count: number }> {
  const counts = new Map<string, { label: string; count: number }>();
  for (const photo of photos) {
    if (!photo.country) continue;
    const key = foldCountryKey(photo.country);
    const entry = counts.get(key) ?? { label: photo.country, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  const countries = Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "fr"))
    .map((entry) => ({ country: entry.label, label: (lang === "en" && PROOF_COUNTRY_LABELS_EN[foldCountryKey(entry.label)]) || entry.label, count: entry.count }));
  return [{ country: "all", label: lang === "en" ? "Every destination" : "Toutes destinations", count: photos.length }, ...countries];
}

/** Noms anglais des pays présents dans l'archive (le reste s'affiche tel quel). */
const PROOF_COUNTRY_LABELS_EN: Record<string, string> = { chine: "China", espagne: "Spain", lituanie: "Lithuania" };

/** Effectifs par type de procédure ; les catégories vides ne sont pas proposées. */
export function proofFilterCounts(
  photos: readonly ProofPhoto[],
  lang: "fr" | "en" = "fr",
): Array<{ filter: ProofFilter; label: string; count: number }> {
  const order: ProofCategory[] = ["visas", "etudes", "immigration", "placements"];
  const categories = order
    .map((category) => ({
      filter: category as ProofFilter,
      label: PROOF_CATEGORY_LABELS[category][lang],
      count: photos.filter((photo) => photo.category === category).length,
    }))
    .filter((entry) => entry.count > 0);
  return [{ filter: "all", label: lang === "en" ? "All" : "Tous", count: photos.length }, ...categories];
}

/** Photo voisine dans la liste affichée, en boucle (navigation du diaporama plein écran). */
export function neighbourIndex(current: number, total: number, direction: 1 | -1): number {
  if (total <= 0) return 0;
  return (current + direction + total) % total;
}
