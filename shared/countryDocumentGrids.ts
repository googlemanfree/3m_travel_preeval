/**
 * Pièces propres à un pays (ou à l'espace Schengen) et à une procédure, pour les destinations qui n'avaient que la liste par défaut
 * (passeport, photo, justificatif de domicile). Chaque ligne renvoie à la source officielle enregistrée pour le pays
 * (officialSourceCatalog) : ces listes sont un guide de préparation, à confirmer sur la source officielle avant tout dépôt.
 */

import { OFFICIAL_SOURCE_CATALOG } from "./officialSourceCatalog";
import { resolveProcedureKind, type ProcedureKind } from "./procedureKind";

export type GridLine = { documentType: string; comment: string };
export type CountryGrid = {
  /** Noms de pays (repliés : minuscules, sans accent) auxquels la grille s'applique. */
  countries: string[];
  /** Clé du pays dans le catalogue des sources officielles (pour citer la source). */
  sourceKey: string;
  /** Remplace la liste par défaut (passeport, photo, justificatif de domicile) quand le pays n'a pas de liste propre. */
  base?: GridLine[];
  byKind: Partial<Record<Exclude<ProcedureKind, "autre">, GridLine[]>>;
};

const fold = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const SCHENGEN_MEMBERS = ["allemagne", "autriche", "belgique", "bulgarie", "croatie", "danemark", "espagne", "estonie", "finlande", "france", "grece", "hongrie", "islande", "italie", "lettonie", "liechtenstein", "lituanie", "luxembourg", "malte", "norvege", "pays bas", "pologne", "portugal", "republique tcheque", "roumanie", "slovaquie", "slovenie", "suede", "suisse"];

/** Pièces communes aux visas de l'espace Schengen (famille), complétées par les grilles propres à chaque pays. */
export const SCHENGEN_FAMILY: Pick<CountryGrid, "byKind"> = {
  byKind: {
    visiteur: [
      { documentType: "Assurance voyage Schengen", comment: "Assurance médicale de voyage valable dans tout l'espace Schengen pour la durée du séjour." },
      { documentType: "Justificatif d'hébergement", comment: "Réservation d'hôtel ou attestation d'accueil pour toute la durée du séjour." },
      { documentType: "Réservation de voyage", comment: "Itinéraire ou réservation de vol aller-retour (sans achat définitif si possible)." },
      { documentType: "Justificatifs de ressources", comment: "Relevés bancaires récents montrant des moyens suffisants pour le séjour." },
    ],
    etudes: [
      { documentType: "Lettre d'admission", comment: "Admission ou pré-admission de l'établissement d'enseignement." },
      { documentType: "Justificatifs de ressources", comment: "Preuves de moyens de subsistance et de paiement de la scolarité pour la durée des études." },
      { documentType: "Assurance maladie", comment: "Couverture médicale pour la durée du séjour d'études." },
    ],
    travail: [
      { documentType: "Contrat ou promesse d'embauche", comment: "Contrat de travail ou promesse d'embauche de l'employeur dans le pays de destination." },
      { documentType: "Autorisation de travail", comment: "Autorisation ou permis de travail demandé par l'employeur auprès de l'administration compétente, selon le pays." },
      { documentType: "Diplômes et attestations d'expérience", comment: "Diplômes et preuves d'expérience correspondant au poste." },
    ],
  },
};

export const COUNTRY_GRIDS: CountryGrid[] = [
  {
    countries: ["royaume uni", "united kingdom", "uk", "angleterre"], sourceKey: "royaume uni",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide couvrant le séjour (une page vierge selon le visa)." }, { documentType: "Photo d'identité", comment: "Photo récente conforme aux exigences du portail UKVI." }],
    byKind: {
      etudes: [
        { documentType: "CAS (Confirmation of Acceptance for Studies)", comment: "Numéro et attestation délivrés par l'établissement titulaire d'une licence de parrainage." },
        { documentType: "Justificatifs de ressources", comment: "Relevés démontrant les fonds exigés pour la scolarité et le séjour, selon les conditions en vigueur." },
        { documentType: "Preuve du niveau d'anglais", comment: "Test reconnu ou dispense selon l'établissement et le cursus." },
        { documentType: "Test de tuberculose", comment: "Certificat requis selon le pays de résidence du candidat." },
      ],
      travail: [
        { documentType: "Certificate of Sponsorship", comment: "Numéro de parrainage délivré par l'employeur titulaire d'une licence de parrainage." },
        { documentType: "Preuve du niveau d'anglais", comment: "Test reconnu ou preuve équivalente selon la voie de visa." },
        { documentType: "Test de tuberculose", comment: "Certificat requis selon le pays de résidence du candidat." },
      ],
      visiteur: [
        { documentType: "Justificatifs de ressources", comment: "Relevés bancaires récents et preuves de moyens pour le séjour." },
        { documentType: "Itinéraire et hébergement", comment: "Programme du séjour et réservation d'hébergement." },
        { documentType: "Preuves d'attaches", comment: "Emploi, famille ou biens démontrant le retour prévu." },
      ],
    },
  },
  {
    countries: ["etats unis", "united states", "usa", "us"], sourceKey: "etats unis",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide, de préférence au-delà de la durée prévue du séjour." }, { documentType: "Photo d'identité", comment: "Photo conforme aux normes du Département d'État pour le formulaire DS-160." }],
    byKind: {
      etudes: [
        { documentType: "Formulaire I-20", comment: "Formulaire délivré par l'établissement agréé (SEVP) après admission." },
        { documentType: "Reçu SEVIS I-901", comment: "Preuve du paiement des frais SEVIS." },
        { documentType: "Confirmation DS-160", comment: "Page de confirmation du formulaire de demande de visa non-immigrant." },
        { documentType: "Justificatifs de ressources", comment: "Preuves du financement des études et du séjour." },
      ],
      visiteur: [
        { documentType: "Confirmation DS-160", comment: "Page de confirmation du formulaire de demande de visa non-immigrant." },
        { documentType: "Reçu des frais de visa", comment: "Preuve du paiement des frais de demande." },
        { documentType: "Preuves d'attaches", comment: "Emploi, famille ou biens démontrant le retour prévu." },
      ],
      travail: [
        { documentType: "Approbation de pétition de l'employeur", comment: "Avis d'approbation (I-797) lorsque la catégorie de visa l'exige." },
        { documentType: "Confirmation DS-160", comment: "Page de confirmation du formulaire de demande de visa non-immigrant." },
        { documentType: "Diplômes et attestations d'expérience", comment: "Diplômes et preuves d'expérience correspondant au poste." },
      ],
    },
  },
  {
    countries: ["irlande", "ireland"], sourceKey: "irlande",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide couvrant le séjour." }, { documentType: "Photo d'identité", comment: "Photo récente conforme aux exigences du portail des visas irlandais." }],
    byKind: {
      etudes: [
        { documentType: "Lettre d'admission", comment: "Offre ou admission d'un établissement reconnu." },
        { documentType: "Justificatifs de ressources", comment: "Preuves du paiement des frais et des moyens de subsistance." },
        { documentType: "Assurance maladie", comment: "Couverture médicale pour la durée du séjour d'études." },
      ],
      travail: [
        { documentType: "Permis de travail (Employment Permit)", comment: "Permis obtenu par l'employeur avant la demande de visa, selon la catégorie." },
        { documentType: "Diplômes et attestations d'expérience", comment: "Diplômes et preuves d'expérience correspondant au poste." },
      ],
      visiteur: [
        { documentType: "Justificatifs de ressources", comment: "Relevés bancaires récents et preuves de moyens pour le séjour." },
        { documentType: "Itinéraire et hébergement", comment: "Programme du séjour et réservation d'hébergement." },
        { documentType: "Preuves d'attaches", comment: "Emploi, famille ou biens démontrant le retour prévu." },
      ],
    },
  },
  {
    countries: ["suisse", "switzerland"], sourceKey: "suisse",
    byKind: {
      etudes: [{ documentType: "Preuve de logement", comment: "Justificatif de logement pour la durée des études, selon le canton." }],
      travail: [{ documentType: "Autorisation cantonale", comment: "Autorisation de séjour avec activité lucrative demandée par l'employeur auprès du canton, avant la demande de visa." }],
    },
  },
  {
    countries: ["pays bas", "netherlands", "hollande"], sourceKey: "pays bas",
    byKind: {
      etudes: [{ documentType: "Preuve de financement", comment: "Preuve de ressources suffisantes pour la durée des études, selon les exigences néerlandaises." }],
      travail: [{ documentType: "Employeur reconnu", comment: "Employeur reconnu comme sponsor par l'administration néerlandaise, qui effectue la demande de permis." }],
    },
  },
  {
    countries: ["emirats arabes unis", "emirats", "dubai", "uae"], sourceKey: "emirats arabes unis",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide au moins six mois après l'arrivée prévue." }, { documentType: "Photo d'identité", comment: "Photo récente sur fond blanc selon les exigences du portail officiel." }],
    byKind: {
      travail: [
        { documentType: "Offre ou contrat de travail", comment: "Offre ou contrat de l'employeur émirati, qui effectue les démarches de permis." },
        { documentType: "Diplômes attestés", comment: "Diplômes attestés ou légalisés selon les exigences émiraties du poste." },
      ],
      etudes: [{ documentType: "Lettre d'admission", comment: "Admission d'un établissement reconnu dans l'émirat de destination." }],
      visiteur: [
        { documentType: "Réservation de voyage", comment: "Billet ou réservation de vol selon le visa demandé." },
        { documentType: "Réservation d'hébergement", comment: "Hôtel ou lettre d'invitation selon le visa demandé." },
      ],
    },
  },
];

/** Grilles applicables à une destination : celle du pays, puis la famille Schengen si le pays en est membre. */
export function gridsForDestination(destination: string | null | undefined): { country: CountryGrid | null; schengen: boolean } {
  const key = fold(destination);
  if (!key) return { country: null, schengen: false };
  const country = COUNTRY_GRIDS.find((grid) => grid.countries.some((name) => key === name || key.includes(name))) ?? null;
  const schengen = SCHENGEN_MEMBERS.some((member) => key === member || key.includes(member));
  return { country, schengen };
}

const KIND_SOURCE_HINT: Partial<Record<ProcedureKind, RegExp>> = {
  etudes: /etud|student|study|studi/i,
  travail: /travail|work|employ|arbeit|emploi|job|skilled/i,
  visiteur: /visit|touris|court s[ée]jour|short.?stay|general|g[ée]n[ée]ral/i,
};

/** Cite la source officielle la plus proche de la procédure (études, travail, visite), à défaut la première enregistrée pour le pays. */
const sourceCitation = (sourceKey: string | null, kind: ProcedureKind): string => {
  const record = sourceKey ? (OFFICIAL_SOURCE_CATALOG as Record<string, { sources: Array<{ label: string; url: string }> }>)[sourceKey] : null;
  const hint = KIND_SOURCE_HINT[kind];
  const source = (hint ? record?.sources.find((item) => hint.test(`${item.label} ${item.url}`)) : null) ?? record?.sources[0];
  return source?.label ? ` Source officielle : ${source.label} (à confirmer avant dépôt).` : " À confirmer sur la source officielle avant dépôt.";
};

/** Pièces de la grille du pays (et de la famille Schengen) pour une procédure, avec leur source officielle. */
export function gridLinesFor(destination: string | null | undefined, procedureLabel: string | null | undefined): GridLine[] {
  const kind = resolveProcedureKind(procedureLabel);
  if (kind === "autre") return [];
  const { country, schengen } = gridsForDestination(destination);
  const lines: GridLine[] = [];
  const citation = sourceCitation(country?.sourceKey ?? (schengen ? fold(destination) : null), kind);
  for (const line of country?.byKind[kind] ?? []) lines.push({ ...line, comment: `${line.comment}${citation}` });
  if (schengen) for (const line of SCHENGEN_FAMILY.byKind[kind] ?? []) lines.push({ ...line, comment: `${line.comment}${sourceCitation(fold(destination), kind)}` });
  return lines;
}

/** Pièces de base propres au pays quand il n'a pas de liste propre ailleurs (remplace le passeport / photo / domicile par défaut). */
export function gridBaseLines(destination: string | null | undefined): GridLine[] | null {
  const { country } = gridsForDestination(destination);
  return country?.base ?? null;
}
