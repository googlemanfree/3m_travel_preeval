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
  /** Nombre de visas ou documents distincts visibles sur la photo (1 par défaut ; une photo de groupe en montre plusieurs). */
  documents?: number;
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
 * Lot « preuves de visas » reçu le 2026-12-20 (Canada, France, Espagne, Lituanie, Chine, Russie, Roumanie, États-Unis, Biélorussie) :
 * accord des clients confirmé par la direction 3M le même jour (carte de décision dans le fil du projet). Chaque image est masquée
 * par le logo 3M (noms, photos, numéros de passeport et de visa, lignes MRZ, codes QR, signataires, numéros perforés) ; pays,
 * type de visa, lieu et dates de délivrance restent lisibles. Les images non masquables ont été écartées et ne sont pas dans le dépôt.
 */
const CONSENT_VISA_PROOFS_2026_12_20: ProofConsent = {
  proofRef: "Accord des clients confirmé par écrit par la direction 3M (AUREOL), lot preuves de visas du 2026-12-20",
  date: "2026-12-20",
};

/** Lot Schengen du 25 décembre 2026 : pays, dates et champs du visa restent lisibles ; photo recouverte par le logo 3M ; nom, Tunis et identifiants du candidat sont masqués. */
const CONSENT_VISA_PROOFS_2026_12_25: ProofConsent = {
  proofRef: "Autorisation de publication confirmée dans la demande du projet 3M, lot preuves Schengen du 2026-12-25",
  date: "2026-12-25",
};

/**
 * ARCHIVE des documents reçus : rien n'y est supprimé. Pour publier un cas, renseigner `obtainedOn` (date) et `consent`
 * (référence de la preuve du consentement + date), et remplacer la légende par une description précise du cas.
 * Toutes les informations personnelles de ces images (noms, numéros, MRZ, dates, codes-barres, signataire) sont masquées avant publication.
 */
export const PROOF_PHOTO_ARCHIVE: ProofPhoto[] = [
  {
    src: "/proof-photos/visa-france-schengen-c-2026-12-1.webp",
    alt: "France : visa Schengen de court séjour, décembre 2026 ; données personnelles masquées par le logo 3M (nom, photo, Tunis, numéros, MRZ, QR code et signature)",
    altEn: "France: Schengen short-stay visa, December 2026; personal data hidden by the 3M logo (name, photo, Tunis, numbers, MRZ, QR code and signature)",
    caption: "France — visa Schengen de court séjour, copie publique anonymisée",
    captionEn: "France — Schengen short-stay visa, anonymised public copy",
    category: "visas",
    country: "France",
    obtainedOn: "2026-12-25",
    consent: CONSENT_VISA_PROOFS_2026_12_25,
  },
  {
    src: "/proof-photos/visa-france-schengen-c-2026-12-2.webp",
    alt: "France : visa Schengen de court séjour, décembre 2026, autre copie ; données personnelles masquées par le logo 3M (nom, photo, Tunis, numéros, MRZ, QR code et signature)",
    altEn: "France: Schengen short-stay visa, December 2026, another copy; personal data hidden by the 3M logo (name, photo, Tunis, numbers, MRZ, QR code and signature)",
    caption: "France — visa Schengen de court séjour, autre copie publique anonymisée",
    captionEn: "France — Schengen short-stay visa, another anonymised public copy",
    category: "visas",
    country: "France",
    obtainedOn: "2026-12-25",
    consent: CONSENT_VISA_PROOFS_2026_12_25,
  },
  {
    src: "/proof-photos/visa-france-schengen-c-2026-12-3.webp",
    alt: "France : visa Schengen de court séjour, décembre 2026, troisième copie ; données personnelles masquées par le logo 3M (nom, photo, Tunis, numéros, MRZ, QR code et signature)",
    altEn: "France: Schengen short-stay visa, December 2026, third copy; personal data hidden by the 3M logo (name, photo, Tunis, numbers, MRZ, QR code and signature)",
    caption: "France — visa Schengen de court séjour, troisième copie publique anonymisée",
    captionEn: "France — Schengen short-stay visa, third anonymised public copy",
    category: "visas",
    country: "France",
    obtainedOn: "2026-12-25",
    consent: CONSENT_VISA_PROOFS_2026_12_25,
  },
  {
    src: "/proof-photos/visa-france-schengen-c-2026-12-4.webp",
    alt: "France : visa Schengen de court séjour, décembre 2026, quatrième copie ; données personnelles masquées par le logo 3M (nom, photo, Tunis, numéros, MRZ, QR code et signature)",
    altEn: "France: Schengen short-stay visa, December 2026, fourth copy; personal data hidden by the 3M logo (name, photo, Tunis, numbers, MRZ, QR code and signature)",
    caption: "France — visa Schengen de court séjour, quatrième copie publique anonymisée",
    captionEn: "France — Schengen short-stay visa, fourth anonymised public copy",
    category: "visas",
    country: "France",
    obtainedOn: "2026-12-25",
    consent: CONSENT_VISA_PROOFS_2026_12_25,
  },
  {
    src: "/proof-photos/visa-malte-schengen-c-2026-12-1.webp",
    alt: "Malte : visa Schengen de court séjour, décembre 2026 ; données personnelles masquées par le logo 3M (nom, photo, Tunis, numéros, MRZ, QR code et signature)",
    altEn: "Malta: Schengen short-stay visa, December 2026; personal data hidden by the 3M logo (name, photo, Tunis, numbers, MRZ, QR code and signature)",
    caption: "Malte — visa Schengen de court séjour, copie publique anonymisée",
    captionEn: "Malta — Schengen short-stay visa, anonymised public copy",
    category: "visas",
    country: "Malte",
    obtainedOn: "2026-12-25",
    consent: CONSENT_VISA_PROOFS_2026_12_25,
  },
  {
    src: "/proof-photos/visa-malte-schengen-c-2026-12-2.webp",
    alt: "Malte : visa Schengen de court séjour, décembre 2026, autre copie ; données personnelles masquées par le logo 3M (nom, photo, Tunis, numéros, MRZ, QR code et signature)",
    altEn: "Malta: Schengen short-stay visa, December 2026, another copy; personal data hidden by the 3M logo (name, photo, Tunis, numbers, MRZ, QR code and signature)",
    caption: "Malte — visa Schengen de court séjour, autre copie publique anonymisée",
    captionEn: "Malta — Schengen short-stay visa, another anonymised public copy",
    category: "visas",
    country: "Malte",
    obtainedOn: "2026-12-25",
    consent: CONSENT_VISA_PROOFS_2026_12_25,
  },
  {
    src: "/proof-photos/visa-pologne-schengen-c-2026-12-1.webp",
    alt: "Pologne : visa Schengen de court séjour, décembre 2026 ; données personnelles masquées par le logo 3M (nom, photo, Tunis, numéros, MRZ, QR code et signature)",
    altEn: "Poland: Schengen short-stay visa, December 2026; personal data hidden by the 3M logo (name, photo, Tunis, numbers, MRZ, QR code and signature)",
    caption: "Pologne — visa Schengen de court séjour, copie publique anonymisée",
    captionEn: "Poland — Schengen short-stay visa, anonymised public copy",
    category: "visas",
    country: "Pologne",
    obtainedOn: "2026-12-25",
    consent: CONSENT_VISA_PROOFS_2026_12_25,
  },
  {
    src: "/proof-photos/visa-autriche-schengen-c-2026-12-1.webp",
    alt: "Autriche : visa Schengen de court séjour, décembre 2026 ; données personnelles masquées par le logo 3M (nom, photo, Tunis, numéros, MRZ, QR code et signature)",
    altEn: "Austria: Schengen short-stay visa, December 2026; personal data hidden by the 3M logo (name, photo, Tunis, numbers, MRZ, QR code and signature)",
    caption: "Autriche — visa Schengen de court séjour, copie publique anonymisée",
    captionEn: "Austria — Schengen short-stay visa, anonymised public copy",
    category: "visas",
    country: "Autriche",
    obtainedOn: "2026-12-25",
    consent: CONSENT_VISA_PROOFS_2026_12_25,
  },
  {
    src: "/proof-photos/visa-france-schengen-c-2026-12-5.webp",
    alt: "France : visa Schengen de court séjour, décembre 2026, cinquième copie ; données personnelles masquées par le logo 3M (nom, photo, Tunis, numéros, MRZ, QR code et signature)",
    altEn: "France: Schengen short-stay visa, December 2026, fifth copy; personal data hidden by the 3M logo (name, photo, Tunis, numbers, MRZ, QR code and signature)",
    caption: "France — visa Schengen de court séjour, cinquième copie publique anonymisée",
    captionEn: "France — Schengen short-stay visa, fifth anonymised public copy",
    category: "visas",
    country: "France",
    obtainedOn: "2026-12-25",
    consent: CONSENT_VISA_PROOFS_2026_12_25,
  },
  {
    src: "/proof-photos/visa-france-schengen-c-2026-12-6.webp",
    alt: "France : visa Schengen de court séjour, décembre 2026, sixième copie ; données personnelles masquées par le logo 3M (nom, photo, Tunis, numéros, MRZ, QR code et signature)",
    altEn: "France: Schengen short-stay visa, December 2026, sixth copy; personal data hidden by the 3M logo (name, photo, Tunis, numbers, MRZ, QR code and signature)",
    caption: "France — visa Schengen de court séjour, sixième copie publique anonymisée",
    captionEn: "France — Schengen short-stay visa, sixth anonymised public copy",
    category: "visas",
    country: "France",
    obtainedOn: "2026-12-25",
    consent: CONSENT_VISA_PROOFS_2026_12_25,
  },
  {
    src: "/proof-photos/visa-france-schengen-c-2026-12-7.webp",
    alt: "France : visa Schengen de court séjour, décembre 2026, septième copie ; données personnelles masquées par le logo 3M (nom, photo, Tunis, numéros, MRZ, QR code et signature)",
    altEn: "France: Schengen short-stay visa, December 2026, seventh copy; personal data hidden by the 3M logo (name, photo, Tunis, numbers, MRZ, QR code and signature)",
    caption: "France — visa Schengen de court séjour, septième copie publique anonymisée",
    captionEn: "France — Schengen short-stay visa, seventh anonymised public copy",
    category: "visas",
    country: "France",
    obtainedOn: "2026-12-25",
    consent: CONSENT_VISA_PROOFS_2026_12_25,
  },
  {
    src: "/proof-photos/visa-malte-schengen-c-2026-12-3.webp",
    alt: "Malte : visa Schengen de court séjour, décembre 2026, troisième copie ; données personnelles masquées par le logo 3M (nom, photo, Tunis, numéros, MRZ, QR code et signature)",
    altEn: "Malta: Schengen short-stay visa, December 2026, third copy; personal data hidden by the 3M logo (name, photo, Tunis, numbers, MRZ, QR code and signature)",
    caption: "Malte — visa Schengen de court séjour, troisième copie publique anonymisée",
    captionEn: "Malta — Schengen short-stay visa, third anonymised public copy",
    category: "visas",
    country: "Malte",
    obtainedOn: "2026-12-25",
    consent: CONSENT_VISA_PROOFS_2026_12_25,
  },
  {
    src: "/proof-photos/visa-malte-schengen-c-2026-12-4.webp",
    alt: "Malte : visa Schengen de court séjour, décembre 2026, quatrième copie ; données personnelles masquées par le logo 3M (nom, photo, Tunis, numéros, MRZ, QR code et signature)",
    altEn: "Malta: Schengen short-stay visa, December 2026, fourth copy; personal data hidden by the 3M logo (name, photo, Tunis, numbers, MRZ, QR code and signature)",
    caption: "Malte — visa Schengen de court séjour, quatrième copie publique anonymisée",
    captionEn: "Malta — Schengen short-stay visa, fourth anonymised public copy",
    category: "visas",
    country: "Malte",
    obtainedOn: "2026-12-25",
    consent: CONSENT_VISA_PROOFS_2026_12_25,
  },
  {
    src: "/proof-photos/visa-malte-schengen-c-2026-12-5.webp",
    alt: "Malte : visa Schengen de court séjour, décembre 2026, cinquième copie ; données personnelles masquées par le logo 3M (nom, photo, Tunis, numéros, MRZ, QR code et signature)",
    altEn: "Malta: Schengen short-stay visa, December 2026, fifth copy; personal data hidden by the 3M logo (name, photo, Tunis, numbers, MRZ, QR code and signature)",
    caption: "Malte — visa Schengen de court séjour, cinquième copie publique anonymisée",
    captionEn: "Malta — Schengen short-stay visa, fifth anonymised public copy",
    category: "visas",
    country: "Malte",
    obtainedOn: "2026-12-25",
    consent: CONSENT_VISA_PROOFS_2026_12_25,
  },
  {
    src: "/proof-photos/visa-canada-v1-x5-2026-10-1.webp",
    documents: 5,
    alt: "Canada : 5 visas visiteur (V-1, entrées multiples), octobre 2026 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Canada: 5 visitor visas (V-1, multiple entries), October 2026; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Canada — 5 visas visiteur (V-1, entrées multiples), délivrés le 5 octobre 2026",
    captionEn: "Canada — 5 visitor visas (V-1, multiple entries), issued 5 October 2026",
    category: "visas",
    country: "Canada",
    obtainedOn: "2026-10-05",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-canada-im1-x4-2026-07-1.webp",
    documents: 4,
    alt: "Canada : 4 visas d'immigrant (résidence permanente, catégorie IM-1), juillet 2026 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Canada: 4 immigrant visas (permanent residence, IM-1 category), July 2026; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Canada — 4 visas d'immigrant (résidence permanente, catégorie IM-1), délivrés à Dakar le 24 juillet 2026",
    captionEn: "Canada — 4 immigrant visas (permanent residence, IM-1 category), issued in Dakar on 24 July 2026",
    category: "immigration",
    country: "Canada",
    obtainedOn: "2026-07-24",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-canada-im1-x3-2026-07-1.webp",
    documents: 3,
    alt: "Canada : 3 visas d'immigrant (résidence permanente, catégorie IM-1), juillet 2026 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Canada: 3 immigrant visas (permanent residence, IM-1 category), July 2026; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Canada — 3 visas d'immigrant (résidence permanente, catégorie IM-1), délivrés à Dakar le 23 juillet 2026",
    captionEn: "Canada — 3 immigrant visas (permanent residence, IM-1 category), issued in Dakar on 23 July 2026",
    category: "immigration",
    country: "Canada",
    obtainedOn: "2026-07-23",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-canada-lettre-rp-2026-06-1.webp",
    alt: "Canada : lettre IRCC sur une demande de résidence permanente (Entrée express) presque terminée, 23 juin 2026 ; données personnelles masquées par le logo 3M (nom, adresse, courriel, IUC, numéro de demande)",
    altEn: "Canada: IRCC letter: permanent residence application (Express Entry) nearly finalised, letter dated June 23, 2026; name, address, email, UCI and application number hidden by the 3M logo",
    caption: "Canada — lettre IRCC : demande de résidence permanente (Entrée express) presque terminée, lettre du 23 juin 2026",
    captionEn: "Canada — IRCC letter: permanent residence application (Express Entry) nearly finalised, letter dated 23 June 2026",
    category: "immigration",
    country: "Canada",
    obtainedOn: "2026-06-23",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-espagne-schengen-c-2026-05-1.webp",
    alt: "Espagne : visa Schengen de court séjour (type C), mai 2026 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Spain: Schengen short-stay visa (type C), May 2026; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Espagne — visa Schengen de court séjour (type C), délivré le 7 mai 2026",
    captionEn: "Spain — Schengen short-stay visa (type C), issued 7 May 2026",
    category: "visas",
    country: "Espagne",
    obtainedOn: "2026-05-07",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-france-schengen-c-2026-05-1.webp",
    alt: "France : visa Schengen tourisme (type C), mai 2026 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "France: Schengen tourist visa (type C), May 2026; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "France — visa Schengen tourisme (type C), délivré le 5 mai 2026",
    captionEn: "France — Schengen tourist visa (type C), issued 5 May 2026",
    category: "visas",
    country: "France",
    obtainedOn: "2026-05-05",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-lituanie-travail-saisonnier-x6-2026-03-1.webp",
    documents: 6,
    alt: "Lituanie : 6 visas nationaux D pour travail saisonnier, mars 2026 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Lithuania: 6 national D visas for seasonal work, March 2026; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Lituanie — 6 visas nationaux D pour travail saisonnier, délivrés le 4 mars 2026",
    captionEn: "Lithuania — 6 national D visas for seasonal work, issued 4 March 2026",
    category: "visas",
    country: "Lituanie",
    obtainedOn: "2026-03-04",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-chine-l-2026-01-1.webp",
    alt: "Chine : visa tourisme (type L), janvier 2026 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "China: tourist visa (type L), January 2026; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Chine — visa tourisme (type L), délivré à Yaoundé le 27 janvier 2026",
    captionEn: "China — tourist visa (type L), issued in Yaoundé on 27 January 2026",
    category: "visas",
    country: "Chine",
    obtainedOn: "2026-01-27",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-roumanie-d-travail-2025-08-1.webp",
    alt: "Roumanie : visa national D pour emploi, août 2025 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Romania: national D visa for employment, August 2025; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Roumanie — visa national D pour emploi, délivré à Abuja le 7 août 2025",
    captionEn: "Romania — national D visa for employment, issued in Abuja on 7 August 2025",
    category: "visas",
    country: "Roumanie",
    obtainedOn: "2025-08-07",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-france-schengen-c-2025-06-1.webp",
    alt: "France : visa Schengen tourisme (type C, entrées multiples), juin 2025 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "France: Schengen tourist visa (type C, multiple entries), June 2025; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "France — visa Schengen tourisme (type C, entrées multiples), délivré à Douala le 27 juin 2025",
    captionEn: "France — Schengen tourist visa (type C, multiple entries), issued in Douala on 27 June 2025",
    category: "visas",
    country: "France",
    obtainedOn: "2025-06-27",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-france-schengen-c-2025-05-1.webp",
    alt: "France : visa Schengen tourisme (type C, entrées multiples), mai 2025 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "France: Schengen tourist visa (type C, multiple entries), May 2025; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "France — visa Schengen tourisme (type C, entrées multiples), délivré à Douala le 7 mai 2025",
    captionEn: "France — Schengen tourist visa (type C, multiple entries), issued in Douala on 7 May 2025",
    category: "visas",
    country: "France",
    obtainedOn: "2025-05-07",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-chine-m-2025-03-1.webp",
    alt: "Chine : visa d'affaires (type M), mars 2025 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "China: business visa (type M), March 2025; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Chine — visa d'affaires (type M), délivré à Yaoundé le 21 mars 2025",
    captionEn: "China — business visa (type M), issued in Yaoundé on 21 March 2025",
    category: "visas",
    country: "Chine",
    obtainedOn: "2025-03-21",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-france-schengen-c-2025-03-1.webp",
    alt: "France : visa Schengen tourisme (type C, entrées multiples), mars 2025 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "France: Schengen tourist visa (type C, multiple entries), March 2025; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "France — visa Schengen tourisme (type C, entrées multiples), délivré à Wuhan (Chine) le 19 mars 2025",
    captionEn: "France — Schengen tourist visa (type C, multiple entries), issued in Wuhan (China) on 19 March 2025",
    category: "visas",
    country: "France",
    obtainedOn: "2025-03-19",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-chine-m-2025-02-1.webp",
    alt: "Chine : visa d'affaires (type M), février 2025 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "China: business visa (type M), February 2025; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Chine — visa d'affaires (type M), délivré à Yaoundé le 13 février 2025",
    captionEn: "China — business visa (type M), issued in Yaoundé on 13 February 2025",
    category: "visas",
    country: "Chine",
    obtainedOn: "2025-02-13",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-russie-tourisme-2025-01-1.webp",
    alt: "Russie : visa tourisme (entrée unique), janvier 2025 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Russia: tourist visa (single entry), January 2025; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Russie — visa tourisme (entrée unique), délivré le 31 janvier 2025",
    captionEn: "Russia — tourist visa (single entry), issued 31 January 2025",
    category: "visas",
    country: "Russie",
    obtainedOn: "2025-01-31",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-bielorussie-c-affaires-2025-01-1.webp",
    alt: "Biélorussie : visa de court séjour (type C, motif affaires), janvier 2025 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Belarus: short-stay visa (type C, business purpose), January 2025; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Biélorussie — visa de court séjour (type C, motif affaires), délivré à Abuja le 29 janvier 2025",
    captionEn: "Belarus — short-stay visa (type C, business purpose), issued in Abuja on 29 January 2025",
    category: "visas",
    country: "Biélorussie",
    obtainedOn: "2025-01-29",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-bielorussie-c-affaires-2025-01-2.webp",
    alt: "Biélorussie : visa de court séjour (type C, motif affaires), janvier 2025 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Belarus: short-stay visa (type C, business purpose), January 2025; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Biélorussie — visa de court séjour (type C, motif affaires), délivré à Abuja le 29 janvier 2025, autre client",
    captionEn: "Belarus — short-stay visa (type C, business purpose), issued in Abuja on 29 January 2025, another client",
    category: "visas",
    country: "Biélorussie",
    obtainedOn: "2025-01-29",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-russie-tourisme-2025-01-2.webp",
    alt: "Russie : visa tourisme (entrée unique), janvier 2025 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Russia: tourist visa (single entry), January 2025; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Russie — visa tourisme (entrée unique), délivré le 29 janvier 2025",
    captionEn: "Russia — tourist visa (single entry), issued 29 January 2025",
    category: "visas",
    country: "Russie",
    obtainedOn: "2025-01-29",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-russie-tourisme-2025-01-3.webp",
    alt: "Russie : visa tourisme (entrée unique), janvier 2025 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Russia: tourist visa (single entry), January 2025; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Russie — visa tourisme (entrée unique), délivré le 29 janvier 2025, autre client",
    captionEn: "Russia — tourist visa (single entry), issued 29 January 2025, another client",
    category: "visas",
    country: "Russie",
    obtainedOn: "2025-01-29",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-chine-z-2025-01-1.webp",
    alt: "Chine : visa de travail (type Z), janvier 2025 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "China: work visa (type Z), January 2025; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Chine — visa de travail (type Z), délivré à Yaoundé le 24 janvier 2025",
    captionEn: "China — work visa (type Z), issued in Yaoundé on 24 January 2025",
    category: "visas",
    country: "Chine",
    obtainedOn: "2025-01-24",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-etats-unis-b1-b2-2025-01-1.webp",
    alt: "États-Unis : visa B1/B2 (affaires et tourisme), janvier 2025 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "United States: B1/B2 visa (business and tourism), January 2025; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "États-Unis — visa B1/B2 (affaires et tourisme), délivré à Dakar le 8 janvier 2025",
    captionEn: "United States — B1/B2 visa (business and tourism), issued in Dakar on 8 January 2025",
    category: "visas",
    country: "États-Unis",
    obtainedOn: "2025-01-08",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-russie-tourisme-2024-12-1.webp",
    alt: "Russie : visa tourisme (entrée unique), décembre 2024 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Russia: tourist visa (single entry), December 2024; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Russie — visa tourisme (entrée unique), délivré le 28 décembre 2024",
    captionEn: "Russia — tourist visa (single entry), issued 28 December 2024",
    category: "visas",
    country: "Russie",
    obtainedOn: "2024-12-28",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-chine-l-2024-12-1.webp",
    alt: "Chine : visa tourisme (type L), décembre 2024 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "China: tourist visa (type L), December 2024; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Chine — visa tourisme (type L), délivré à Dakar le 27 décembre 2024",
    captionEn: "China — tourist visa (type L), issued in Dakar on 27 December 2024",
    category: "visas",
    country: "Chine",
    obtainedOn: "2024-12-27",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-canada-v1-2024-11-1.webp",
    alt: "Canada : visa visiteur (V-1, entrées multiples), novembre 2024 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Canada: visitor visa (V-1, multiple entries), November 2024; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Canada — visa visiteur (V-1, entrées multiples), délivré à Dakar le 28 novembre 2024",
    captionEn: "Canada — visitor visa (V-1, multiple entries), issued in Dakar on 28 November 2024",
    category: "visas",
    country: "Canada",
    obtainedOn: "2024-11-28",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-canada-v1-2024-10-1.webp",
    alt: "Canada : visa visiteur (V-1, entrées multiples), octobre 2024 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Canada: visitor visa (V-1, multiple entries), October 2024; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Canada — visa visiteur (V-1, entrées multiples), délivré à Bucarest le 11 octobre 2024",
    captionEn: "Canada — visitor visa (V-1, multiple entries), issued in Bucharest on 11 October 2024",
    category: "visas",
    country: "Canada",
    obtainedOn: "2024-10-11",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-russie-tourisme-2024-08-2.webp",
    alt: "Russie : visa tourisme (entrée unique), août 2024 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Russia: tourist visa (single entry), August 2024; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Russie — visa tourisme (entrée unique), délivré le 9 août 2024",
    captionEn: "Russia — tourist visa (single entry), issued 9 August 2024",
    category: "visas",
    country: "Russie",
    obtainedOn: "2024-08-09",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-russie-tourisme-2024-08-3.webp",
    alt: "Russie : visa tourisme (entrée unique), août 2024 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Russia: tourist visa (single entry), August 2024; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Russie — visa tourisme (entrée unique), délivré le 9 août 2024, autre client",
    captionEn: "Russia — tourist visa (single entry), issued 9 August 2024, another client",
    category: "visas",
    country: "Russie",
    obtainedOn: "2024-08-09",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-russie-tourisme-2024-08-1.webp",
    alt: "Russie : visa tourisme (entrée unique), août 2024 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Russia: tourist visa (single entry), August 2024; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Russie — visa tourisme (entrée unique), délivré le 7 août 2024",
    captionEn: "Russia — tourist visa (single entry), issued 7 August 2024",
    category: "visas",
    country: "Russie",
    obtainedOn: "2024-08-07",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-france-schengen-c-2024-08-1.webp",
    alt: "France : visa Schengen tourisme (type C), août 2024 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "France: Schengen tourist visa (type C), August 2024; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "France — visa Schengen tourisme (type C), délivré à Douala le 5 août 2024",
    captionEn: "France — Schengen tourist visa (type C), issued in Douala on 5 August 2024",
    category: "visas",
    country: "France",
    obtainedOn: "2024-08-05",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-russie-tourisme-2024-08-4.webp",
    alt: "Russie : visa tourisme (entrée unique), août 2024 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Russia: tourist visa (single entry), August 2024; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Russie — visa tourisme (entrée unique), délivré le 1er août 2024",
    captionEn: "Russia — tourist visa (single entry), issued 1 August 2024",
    category: "visas",
    country: "Russie",
    obtainedOn: "2024-08-01",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
  {
    src: "/proof-photos/visa-russie-tourisme-2024-06-1.webp",
    alt: "Russie : visa tourisme (entrée unique), juin 2024 ; données personnelles masquées par le logo 3M (noms, photos, numéros, lignes MRZ, codes QR)",
    altEn: "Russia: tourist visa (single entry), June 2024; names, photos, numbers, MRZ lines and QR codes hidden by the 3M logo",
    caption: "Russie — visa tourisme (entrée unique), délivré le 12 juin 2024",
    captionEn: "Russia — tourist visa (single entry), issued 12 June 2024",
    category: "visas",
    country: "Russie",
    obtainedOn: "2024-06-12",
    consent: CONSENT_VISA_PROOFS_2026_12_20,
  },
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
export const PROOF_COUNTRY_LABELS_EN: Record<string, string> = {
  france: "France",
  canada: "Canada",
  malte: "Malta",
  pologne: "Poland",
  autriche: "Austria",
  chine: "China",
  espagne: "Spain",
  lituanie: "Lithuania",
  russie: "Russia",
  roumanie: "Romania",
  "etats unis": "United States",
  bielorussie: "Belarus",
};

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

/** Nom du pays dans la langue de la page (repli sur le nom français lu sur le document). */
export function proofCountryLabel(country: string, lang: "fr" | "en" = "fr"): string {
  return (lang === "en" && PROOF_COUNTRY_LABELS_EN[foldCountryKey(country)]) || country;
}

/** Ancre stable d'un pays sur la page « Nos preuves » (ex. « etats-unis »). */
export function proofCountryAnchor(country: string): string {
  return foldCountryKey(country).replace(/\s+/g, "-");
}

/** Nombre de documents visibles sur un ensemble de photos (une photo de groupe compte chacun de ses visas). */
export function proofDocumentCount(photos: readonly ProofPhoto[]): number {
  return photos.reduce((total, photo) => total + Math.max(1, Math.floor(photo.documents ?? 1)), 0);
}

export type ProofCountryGroup = {
  country: string;
  anchor: string;
  photos: ProofPhoto[];
  documents: number;
  /** Date d'obtention la plus récente du pays (AAAA-MM-JJ). */
  latest: string;
};

/** Preuves publiées regroupées par pays, du pays le plus fourni au moins fourni ; dans chaque pays, la plus récente d'abord. */
export function proofsByCountry(photos: readonly ProofPhoto[] = PROOF_PHOTOS): ProofCountryGroup[] {
  const groups = new Map<string, ProofCountryGroup>();
  for (const photo of photos) {
    if (!photo.country) continue;
    const key = foldCountryKey(photo.country);
    const group = groups.get(key) ?? { country: photo.country, anchor: proofCountryAnchor(photo.country), photos: [], documents: 0, latest: "" };
    group.photos.push(photo);
    group.documents += Math.max(1, Math.floor(photo.documents ?? 1));
    if ((photo.obtainedOn ?? "") > group.latest) group.latest = photo.obtainedOn ?? "";
    groups.set(key, group);
  }
  return Array.from(groups.values())
    .map((group) => ({ ...group, photos: [...group.photos].sort((a, b) => (b.obtainedOn ?? "").localeCompare(a.obtainedOn ?? "")) }))
    .sort((a, b) => b.documents - a.documents || a.country.localeCompare(b.country, "fr"));
}
