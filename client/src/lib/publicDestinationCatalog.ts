import { ADMIN_CONSULAR_CATALOG, type AdminConsularCatalogEntry } from "@/lib/adminConsularCatalog";
import { evisasDatabaseComplete } from "@/data/evisasDatabaseComplete";
import { procedures107Complete, type CountryProcedureComplete } from "@/data/procedures107Complete";
import { countUniqueDestinations } from "@shared/procedureCatalogStats";
import { procedurePagePath } from "@shared/procedurePageRedirects";

export type PublicDestinationDetail = {
  procedure: CountryProcedureComplete;
  sources: AdminConsularCatalogEntry["resources"];
  lastUpdatedAt: string;
  lastUpdatedIso: string;
  consular: Pick<
    AdminConsularCatalogEntry,
    "countryCode" | "officialPortalUrl" | "officialPortalLabel" | "officialVerifiedAt" | "verificationStatus" | "sourceSummary"
  >;
};

// Les mêmes chaînes (noms de pays, identifiants) sont normalisées des milliers de fois au chargement : on garde le résultat.
const NORMALIZED_CACHE = new Map<string, string>();
const NORMALIZED_CACHE_LIMIT = 4000;

const normalizeDestination = (value: string) => {
  const cached = NORMALIZED_CACHE.get(value);
  if (cached !== undefined) return cached;
  const result = computeNormalizedDestination(value);
  if (NORMALIZED_CACHE.size < NORMALIZED_CACHE_LIMIT) NORMALIZED_CACHE.set(value, result);
  return result;
};

const computeNormalizedDestination = (value: string) => {
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    // La valeur de route peut ne pas être encodée : poursuivre avec sa forme reçue.
  }
  return decoded
    .trim()
    .toLocaleLowerCase("fr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/duba[iï]\s*\/?\s*eau|emirats-arabes-unis-?dubai/g, "emirats-arabes-unis")
    .replace(/rep-?tcheque/g, "republique-tcheque")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
};

const destinationSearchSynonyms: Record<string, readonly string[]> = {
  allemagne: ["germany", "deutschland"],
  belgique: ["belgium"],
  canada: ["canadien", "canadian"],
  "coree-du-sud": ["south korea", "korea"],
  "cote-d-ivoire": ["ivory coast", "ivoire"],
  egypte: ["egypt"],
  "emirats-arabes-unis": ["dubai", "dubaï", "eau", "uae", "united arab emirates"],
  espagne: ["spain"],
  ethiopie: ["ethiopia"],
  "etats-unis": ["usa", "united states", "america", "amerique"],
  italie: ["italy"],
  japon: ["japan"],
  "nouvelle-zelande": ["new zealand", "nz"],
  "pays-bas": ["hollande", "holland", "netherlands"],
  "republique-tcheque": ["tchequie", "czech republic", "czechia"],
  "royaume-uni": ["angleterre", "england", "uk", "grande-bretagne", "united kingdom"],
  "sri-lanka": ["ceylan", "ceylon"],
  turquie: ["turkey", "turkiye", "türkiye"],
};

export const normalizePublicDestinationSearchTerm = (value: string) => normalizeDestination(value);

export const getPublicDestinationSearchTerms = (procedure: Pick<CountryProcedureComplete, "id" | "name">) => [
  procedure.name,
  procedure.id,
  ...(destinationSearchSynonyms[normalizeDestination(procedure.name)] ?? []),
];

const categoryToVisaType = {
  travail: "travail",
  etudes: "etudes",
  visiteur: "visiteur",
} as const;

// Index construits une seule fois, avec la même règle qu'une recherche « premier élément qui correspond » :
// pour une clé donnée, l'entrée retenue est la première de la liste dont le nom OU le code normalisé est égal à la clé.
let consularIndex: Map<string, AdminConsularCatalogEntry> | null = null;
const consularForCountry = (countryName: string) => {
  if (!consularIndex) {
    consularIndex = new Map();
    for (const entry of ADMIN_CONSULAR_CATALOG) {
      for (const raw of [entry.countryName, entry.countryCode]) {
        const k = normalizeDestination(raw);
        if (!consularIndex.has(k)) consularIndex.set(k, entry);
      }
    }
  }
  return consularIndex.get(normalizeDestination(countryName));
};

type EvisaEntry = (typeof evisasDatabaseComplete)[number];
let evisaIndex: { byId: Map<string, number>; byCountry: Map<string, number> } | null = null;
const evisaForProcedure = (procedure: Pick<CountryProcedureComplete, "id" | "name">): EvisaEntry | undefined => {
  if (!evisaIndex) {
    evisaIndex = { byId: new Map(), byCountry: new Map() };
    evisasDatabaseComplete.forEach((destination, index) => {
      const idKey = `${destination.id}-evisa`;
      if (!evisaIndex!.byId.has(idKey)) evisaIndex!.byId.set(idKey, index);
      const countryKey = normalizeDestination(destination.country);
      if (!evisaIndex!.byCountry.has(countryKey)) evisaIndex!.byCountry.set(countryKey, index);
    });
  }
  const byId = evisaIndex.byId.get(procedure.id);
  const byCountry = evisaIndex.byCountry.get(normalizeDestination(procedure.name));
  const index = byId === undefined ? byCountry : byCountry === undefined ? byId : Math.min(byId, byCountry);
  return index === undefined ? undefined : evisasDatabaseComplete[index];
};

const guideMatchesProcedure = (
  procedure: Pick<CountryProcedureComplete, "visaType">,
  resource: { category: string; title: string },
) => {
  if (resource.category === procedure.visaType) return true;
  if (resource.category !== "guide") return false;

  const title = normalizeDestination(resource.title);
  const hints = procedure.visaType === "travail"
    ? ["travail", "emploi", "contrat"]
    : procedure.visaType === "etudes"
      ? ["etudes", "formation", "universite"]
      : ["visiteur", "tourisme", "evisa", "voyage"];
  return hints.some((hint) => title.includes(hint));
};

const detailFromProcedure = (procedure: CountryProcedureComplete): PublicDestinationDetail => {
  const consular = consularForCountry(procedure.name);
  const evisaMatch = evisaForProcedure(procedure);
  const verifiedAt = consular?.officialVerifiedAt ?? evisaMatch?.officialVerifiedAt ?? "14 octobre 2026";
  const sources = (consular?.resources ?? []).filter((resource) => guideMatchesProcedure(procedure, resource));
  return {
    procedure,
    sources,
    lastUpdatedAt: verifiedAt,
    lastUpdatedIso: "2026-10-14",
    consular: {
      countryCode: consular?.countryCode ?? normalizeDestination(procedure.name),
      officialPortalUrl: consular?.officialPortalUrl ?? evisaMatch?.officialPortalUrl,
      officialPortalLabel: consular?.officialPortalLabel ?? evisaMatch?.officialPortalLabel,
      officialVerifiedAt: verifiedAt,
      verificationStatus: consular?.verificationStatus ?? (evisaMatch?.officialPortalUrl ? "verifie" : "a_completer"),
      sourceSummary: sources.length
        ? `${sources.length} guide${sources.length > 1 ? "s" : ""} 3M associé${sources.length > 1 ? "s" : ""} à cette procédure`
        : "Guide 3M en cours de consolidation pour cette procédure",
    },
  };
};

export const getGuideLastUpdatedAt = (resource: { title: string }) => {
  const year = resource.title.match(/20\d{2}/)?.[0];
  return year ? `Mis à jour en ${year} — vérifié le 14 octobre 2026` : "Vérifié le 14 octobre 2026";
};

export const isRecentlyUpdated = (isoDate: string, days = 45) => {
  const timestamp = new Date(`${isoDate}T00:00:00`).getTime();
  return Number.isFinite(timestamp) && Date.now() - timestamp <= days * 24 * 60 * 60 * 1000;
};

export const isDestinationRecentlyUpdated = (detail: PublicDestinationDetail) => isRecentlyUpdated(detail.lastUpdatedIso);

// Les 91 procédures documentées sont complétées par 16 destinations e‑Visa
// déjà référencées avec leurs exigences. Cela constitue les 107 fiches publiques.
const E_VISA_PAGE_IDS = new Set([
  "egypte",
  "tanzanie",
  "maroc",
  "ethiopie",
  "ouganda",
  "rwanda",
  "djibouti",
  "dubai",
  "turquie",
  "inde",
  "vietnam",
  "cambodge",
  "srilanka",
  "albanie",
  "bahrein",
  "oman",
]);

const evisaProcedures: CountryProcedureComplete[] = evisasDatabaseComplete
  .filter((destination) => E_VISA_PAGE_IDS.has(destination.id))
  .map((destination) => ({
    id: `${destination.id}-evisa`,
    name: destination.country.replace(" (Dubaï)", ""),
    flag: destination.flag,
    region: destination.region,
    visaType: "visiteur" as const,
    pdfUrl: "",
    description: destination.note,
    detailedDescription: destination.culture,
    processingTime: destination.delay,
    cost: destination.fee,
    minSalary: undefined,
    totalCost: "Selon les frais officiels en vigueur",
    difficulty: "moyen" as const,
    highlights: destination.highlights,
    steps: destination.steps,
    requiredDocuments: [
      {
        category: "Pièces indiquées pour cette procédure",
        documents: destination.docs.split(",").map((document) => document.trim()).filter(Boolean),
      },
    ],
  }));

export const PUBLIC_DESTINATION_DETAILS: PublicDestinationDetail[] = [
  ...procedures107Complete,
  ...evisaProcedures,
].map(detailFromProcedure);

export const PUBLIC_DESTINATION_PAGE_COUNT = PUBLIC_DESTINATION_DETAILS.length;

/**
 * Compteurs canoniques pour l’accueil et /procedures — une seule source de vérité.
 * ficheCount = pages catalogue ; destinationCount = pays distincts couverts.
 */
export const PUBLIC_CATALOGUE_STATS = {
  documentedProcedureCount: procedures107Complete.length,
  evisaFicheCount: evisaProcedures.length,
  ficheCount: PUBLIC_DESTINATION_PAGE_COUNT,
  destinationCount: countUniqueDestinations(PUBLIC_DESTINATION_DETAILS.map((detail) => detail.procedure.id)),
  documentedDestinationCount: countUniqueDestinations(procedures107Complete.map((procedure) => procedure.id)),
} as const;

/**
 * Résout les identifiants canoniques, les anciennes URL à base de nom de pays
 * et les variantes encodées. La page de détail ne doit jamais dépendre d'une
 * correspondance littérale fragile provenant d'un ancien bouton ou d'une URL
 * enregistrée dans les favoris.
 */
export const getPublicDestinationDetail = (id?: string) => {
  if (!id) return undefined;
  const normalizedId = normalizeDestination(id);

  return (
    PUBLIC_DESTINATION_DETAILS.find((detail) => detail.procedure.id === id) ??
    PUBLIC_DESTINATION_DETAILS.find((detail) => normalizeDestination(detail.procedure.id) === normalizedId) ??
    PUBLIC_DESTINATION_DETAILS.find((detail) => normalizeDestination(detail.procedure.name) === normalizedId)
  );
};

export const getPublicDestinationPath = (idOrName: string) => {
  const detail = getPublicDestinationDetail(idOrName);
  return detail ? procedurePagePath(detail.procedure.id) : "/procedures";
};

export const getDestinationDetailForResource = (resource: { country: string; category: string }) => {
  const countryKey = normalizeDestination(resource.country);
  const expectedVisaType = categoryToVisaType[resource.category as keyof typeof categoryToVisaType];
  return (
    PUBLIC_DESTINATION_DETAILS.find(
      (detail) =>
        normalizeDestination(detail.procedure.name) === countryKey &&
        (!expectedVisaType || detail.procedure.visaType === expectedVisaType),
    ) ??
    PUBLIC_DESTINATION_DETAILS.find((detail) => normalizeDestination(detail.procedure.name) === countryKey)
  );
};

export const getDestinationDetailForProcedure = (countryName: string, visaType?: string) =>
  PUBLIC_DESTINATION_DETAILS.find(
    (detail) =>
      normalizeDestination(detail.procedure.name) === normalizeDestination(countryName) &&
      (!visaType || detail.procedure.visaType === ({
        travail: "travail",
        études: "etudes",
        etudes: "etudes",
        visiteur: "visiteur",
      } as Record<string, "travail" | "etudes" | "visiteur">)[visaType.toLocaleLowerCase("fr")]),
  ) ?? PUBLIC_DESTINATION_DETAILS.find((detail) => normalizeDestination(detail.procedure.name) === normalizeDestination(countryName));
