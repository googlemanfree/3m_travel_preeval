export type ProofCategory = "visas" | "etudes" | "immigration" | "placements";

/** Accord écrit du client pour publier ce cas : référence de la preuve conservée par l'agence et date de l'accord. */
export type ProofConsent = { proofRef: string; date: string };

export type ProofPhoto = {
  src: string;
  alt: string;
  caption: string;
  category: ProofCategory;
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

export const PROOF_CATEGORY_LABELS: Record<ProofCategory, { fr: string; en: string }> = {
  visas: { fr: "Visas", en: "Visas" },
  etudes: { fr: "Études", en: "Studies" },
  immigration: { fr: "Immigration", en: "Immigration" },
  placements: { fr: "Placements", en: "Placements" },
};

/**
 * ARCHIVE des documents reçus : rien n'y est supprimé. Pour publier un cas, renseigner `obtainedOn` (date) et `consent`
 * (référence de la preuve du consentement + date), et remplacer la légende par une description précise du cas.
 * Toutes les informations personnelles de ces images (noms, numéros, MRZ, dates, codes-barres, signataire) sont masquées avant publication.
 */
export const PROOF_PHOTO_ARCHIVE: ProofPhoto[] = [
  {
    src: "/proof-photos/proof-visa-france-1.jpg",
    alt: "Parcours d’études / mobilité France présenté sans donnée personnelle identifiable",
    caption: "Parcours études — préparation et suivi du dossier académique (extrait masqué)",
    category: "etudes",
  },
  {
    src: "/proof-photos/proof-express-entry-letter-1.jpg",
    alt: "Document de parcours d’immigration Canada avec les informations personnelles masquées",
    caption: "Immigration — exemple de document de parcours traité avec données masquées",
    category: "immigration",
  },
  {
    src: "/proof-photos/proof-letter-1.jpg",
    alt: "Lettre de confirmation IRCC — résidence permanente Canada, informations personnelles masquées",
    caption: "Confirmation officielle IRCC — traitement de résidence permanente",
    category: "immigration",
  },
  {
    src: "/proof-photos/proof-pr-letters-passports-1.jpg",
    alt: "Confirmations de résidence permanente et passeports de clients, informations personnelles masquées",
    caption: "Dossiers de résidence permanente Canada traités par 3M TRAVEL AGENCY",
    category: "immigration",
  },
  {
    src: "/proof-photos/proof-visas-2x2-1.jpg",
    alt: "Visas Canada approuvés dans des passeports de clients, informations personnelles masquées",
    caption: "Visas Canada obtenus par des candidats accompagnés depuis Yaoundé",
    category: "visas",
  },
  {
    src: "/proof-photos/proof-china-visa-1.jpg",
    alt: "Visa Chine approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Visa de travail Chine obtenu grâce à l'accompagnement 3M TRAVEL AGENCY",
    category: "visas",
  },
  {
    src: "/proof-photos/proof-china-visa-2.jpg",
    alt: "Visa Chine approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Dossier de visa Chine traité et validé pour un candidat camerounais",
    category: "visas",
  },
  {
    src: "/proof-photos/proof-canada-visa-1.jpg",
    alt: "Visa Canada approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Visa de résident permanent Canada obtenu par un candidat accompagné",
    category: "visas",
  },
  {
    src: "/proof-photos/proof-china-visa-3.jpg",
    alt: "Visa Chine approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Visa Chine délivré à Yaoundé pour un candidat suivi par 3M TRAVEL AGENCY",
    category: "visas",
  },
  {
    src: "/proof-photos/proof-china-visa-4.jpg",
    alt: "Visa Chine approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Nouveau dossier de visa Chine mené à terme depuis Yaoundé",
    category: "visas",
  },
  {
    src: "/proof-photos/proof-china-visa-5.jpg",
    alt: "Visa Chine approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Visa Chine obtenu par un candidat accompagné par 3M TRAVEL AGENCY",
    category: "visas",
  },
  {
    src: "/proof-photos/proof-schengen-visa-1.jpg",
    alt: "Visa Schengen (Lituanie) approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Visa Schengen obtenu pour un candidat accompagné par 3M TRAVEL AGENCY",
    category: "visas",
  },
  {
    src: "/proof-photos/proof-schengen-visa-2.jpg",
    alt: "Visa Schengen (Lituanie) approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Dossier de visa Schengen traité et validé depuis Yaoundé",
    category: "visas",
  },
  {
    src: "/proof-photos/proof-schengen-visa-3.jpg",
    alt: "Visa Schengen (Lituanie) approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Visa Schengen pour travail saisonnier obtenu par un candidat suivi par 3M TRAVEL AGENCY",
    category: "visas",
  },
  {
    src: "/proof-photos/proof-schengen-visa-4.jpg",
    alt: "Visa Schengen (Lituanie) approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Nouveau dossier de visa Schengen mené à terme depuis Yaoundé",
    category: "visas",
  },
  {
    src: "/proof-photos/proof-schengen-visa-5.jpg",
    alt: "Visa Schengen (Lituanie) approuvé dans un passeport de client, informations personnelles masquées",
    caption: "Visa Schengen délivré à un candidat accompagné de bout en bout par 3M TRAVEL AGENCY",
    category: "visas",
  },
  {
    src: "/proof-photos/proof-visa-espagne-1.jpg",
    alt: "Visa Schengen Espagne approuvé, informations personnelles masquées",
    caption: "Visa Schengen Espagne obtenu pour un candidat accompagné par 3M TRAVEL AGENCY",
    category: "visas",
  },
  {
    src: "/proof-photos/proof-visa-france-2.jpg",
    alt: "Visa Schengen France (visite familiale) approuvé, informations personnelles masquées",
    caption: "Visa Schengen France — visite familiale — dossier traité par 3M TRAVEL AGENCY",
    category: "visas",
  },
  {
    src: "/proof-photos/proof-visa-france-3.jpg",
    alt: "Visa Schengen France (tourisme) approuvé, informations personnelles masquées",
    caption: "Nouveau visa Schengen France mené à terme depuis Yaoundé",
    category: "visas",
  },
];

/** Cas publiés sur le site : datés, avec consentement prouvé, sans doublon (voir `publishableProofs`). */
export const PROOF_PHOTOS: ProofPhoto[] = publishableProofs(PROOF_PHOTO_ARCHIVE);

export type ProofFilter = "all" | ProofCategory;

export const PROOF_COLLAPSED_COUNT = 6;

export function filterProofPhotos(photos: readonly ProofPhoto[], filter: ProofFilter): ProofPhoto[] {
  return filter === "all" ? [...photos] : photos.filter((photo) => photo.category === filter);
}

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
