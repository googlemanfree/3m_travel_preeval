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

/** Relecture par un conseiller : date et auteur ; elle remplace la mention « à confirmer avant dépôt » par « relu par l'agence le … ». */
export type GridReview = { reviewedAt: string; reviewedBy?: string; note?: string };
export type GridOverride = { lines?: GridLine[]; review?: GridReview };
/** Clé d'un réglage : « <sourceKey>:<procédure> » (ex. « allemagne:etudes »). */
export type GridOverrides = Record<string, GridOverride>;
export const gridOverrideKey = (sourceKey: string, kind: string) => `${sourceKey}:${kind}`;

/** Réglages chargés depuis la base (serveur : minuterie ; navigateur : requête publique). Vide par défaut : sans réglage, rien ne change. */
let overrides: GridOverrides = {};
export const setGridOverrides = (next: GridOverrides | null | undefined) => { overrides = next ?? {}; };
export const getGridOverrides = (): GridOverrides => overrides;

/** Nom d'affichage de chaque grille (pour l'écran de relecture). */
export const GRID_LABELS: Record<string, string> = {
  "royaume uni": "Royaume-Uni", "etats unis": "États-Unis", irlande: "Irlande", suisse: "Suisse", "pays bas": "Pays-Bas", "emirats arabes unis": "Émirats arabes unis",
  allemagne: "Allemagne", france: "France", italie: "Italie", australie: "Australie", "nouvelle zelande": "Nouvelle-Zélande", qatar: "Qatar", turkiye: "Türkiye", maroc: "Maroc",
  portugal: "Portugal", pologne: "Pologne", japon: "Japon", "coree du sud": "Corée du Sud", malaisie: "Malaisie", inde: "Inde", "afrique du sud": "Afrique du Sud", chypre: "Chypre", serbie: "Serbie", rwanda: "Rwanda",
};
export const GRID_KIND_LABELS: Record<string, string> = { travail: "Travail", etudes: "Études", visiteur: "Visite", famille: "Regroupement familial", residence: "Résidence", evisa: "e-Visa" };

const formatFrDate = (iso: string) => { const date = new Date(iso); return Number.isNaN(date.getTime()) ? "" : `${String(date.getUTCDate()).padStart(2, "0")}/${String(date.getUTCMonth() + 1).padStart(2, "0")}/${date.getUTCFullYear()}`; };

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
  {
    countries: ["allemagne", "germany", "deutschland"], sourceKey: "allemagne",
    byKind: {
      etudes: [
        { documentType: "Lettre d'admission universitaire", comment: "Admission (Zulassung) de l'université ou d'un établissement reconnu, ou preuve de candidature selon le visa." },
        { documentType: "Compte bloqué (Sperrkonto)", comment: "Preuve de financement des études : compte bloqué ou autre preuve de ressources acceptée par la mission allemande." },
        { documentType: "Preuve de langue", comment: "Niveau d'allemand ou d'anglais exigé par le programme." },
      ],
      travail: [
        { documentType: "Reconnaissance du diplôme", comment: "Diplôme reconnu ou équivalent (base anabin / procédure de reconnaissance), selon la profession." },
        { documentType: "Contrat ou promesse d'embauche", comment: "Contrat ou offre ferme d'une entreprise en Allemagne ; la carte des opportunités suit un système à points sans offre." },
      ],
      famille: [
        { documentType: "Acte de mariage ou de filiation", comment: "Acte d'état civil légalisé ou apostillé et traduit." },
        { documentType: "Preuve de logement", comment: "Logement suffisant pour la famille en Allemagne." },
        { documentType: "Preuve de langue (A1)", comment: "Niveau A1 d'allemand pour le conjoint, sauf dispense." },
      ],
    },
  },
  {
    countries: ["france"], sourceKey: "france",
    byKind: {
      etudes: [
        { documentType: "Dossier Études en France (Campus France)", comment: "Candidature sur la plateforme Études en France et attestation de la procédure, quand elle s'applique au pays de résidence." },
        { documentType: "Attestation d'inscription ou de pré-inscription", comment: "Lettre d'admission de l'établissement français." },
        { documentType: "Preuve de ressources", comment: "Ressources mensuelles suffisantes pour la durée de l'année d'études." },
        { documentType: "Justificatif d'hébergement", comment: "Réservation ou attestation de logement pour les premiers mois." },
      ],
      travail: [
        { documentType: "Contrat ou promesse d'embauche", comment: "Contrat de travail ou promesse d'embauche d'une entreprise en France." },
        { documentType: "Autorisation de travail", comment: "Autorisation de travail demandée par l'entreprise auprès de l'administration du travail, ou titre de séjour de type talent selon le profil." },
      ],
      famille: [
        { documentType: "Acte de mariage ou de filiation", comment: "Acte d'état civil récent, légalisé ou apostillé selon le pays, et traduit." },
        { documentType: "Preuve de ressources et de logement du regroupant", comment: "Ressources stables et logement suffisant du membre de la famille installé en France." },
      ],
    },
  },
  {
    countries: ["italie", "italy", "italia"], sourceKey: "italie",
    byKind: {
      etudes: [
        { documentType: "Pré-inscription Universitaly", comment: "Pré-inscription sur le portail Universitaly et lettre d'admission de l'établissement." },
        { documentType: "Déclaration de valeur du diplôme", comment: "Déclaration de valeur ou attestation de comparabilité du dernier diplôme, délivrée par la représentation italienne ou un centre reconnu." },
        { documentType: "Preuve de ressources", comment: "Moyens de subsistance et d'hébergement pour la durée des études." },
      ],
      travail: [
        { documentType: "Nulla osta au travail", comment: "Autorisation (nulla osta) demandée par l'entreprise au guichet unique de l'immigration, dans le cadre des quotas annuels." },
      ],
    },
  },
  {
    countries: ["australie", "australia"], sourceKey: "australie",
    byKind: {
      etudes: [
        { documentType: "Confirmation d'inscription (CoE)", comment: "Confirmation of Enrolment délivrée par un établissement inscrit au registre CRICOS." },
        { documentType: "Assurance santé étudiant (OSHC)", comment: "Couverture santé obligatoire pour toute la durée du visa étudiant." },
        { documentType: "Déclaration de véritable étudiant", comment: "Réponses écrites démontrant l'intention réelle d'étudier (Genuine Student)." },
        { documentType: "Preuve de langue", comment: "Résultat IELTS, PTE ou équivalent accepté par l'établissement et le visa." },
      ],
      travail: [
        { documentType: "Évaluation des compétences", comment: "Évaluation par l'organisme compétent pour le métier visé (skills assessment)." },
        { documentType: "Preuve de langue anglaise", comment: "Résultat IELTS, PTE ou équivalent au niveau exigé pour le visa." },
        { documentType: "Manifestation d'intérêt (SkillSelect)", comment: "Expression d'intérêt déposée dans SkillSelect pour les visas à points." },
      ],
      visiteur: [{ documentType: "Justificatifs de ressources", comment: "Relevés bancaires et preuve de moyens pour la durée du séjour." }],
    },
  },
  {
    countries: ["nouvelle zelande", "new zealand"], sourceKey: "nouvelle zelande",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide au moins trois mois après la date de départ prévue de Nouvelle-Zélande." }, { documentType: "Photo d'identité", comment: "Photo récente conforme aux exigences du portail Immigration New Zealand." }],
    byKind: {
      etudes: [
        { documentType: "Offre de place (Offer of Place)", comment: "Offre d'un établissement reconnu pour un programme éligible." },
        { documentType: "Preuve de fonds", comment: "Fonds pour la vie courante pendant les études, en plus des frais de scolarité." },
        { documentType: "Certificats médical et de moralité", comment: "Certificats demandés selon la durée du séjour et le pays de résidence." },
      ],
      travail: [
        { documentType: "Offre d'emploi d'une entreprise accréditée", comment: "Offre d'une entreprise accréditée auprès d'Immigration New Zealand pour le visa de travail." },
        { documentType: "Diplômes et preuves d'expérience", comment: "Qualifications et expérience correspondant au poste." },
      ],
    },
  },
  {
    countries: ["qatar"], sourceKey: "qatar",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide au moins six mois après l'arrivée prévue." }, { documentType: "Photo d'identité", comment: "Photo récente sur fond blanc." }],
    byKind: {
      travail: [
        { documentType: "Offre ou contrat de travail", comment: "Offre d'une entreprise au Qatar, qui effectue les démarches du permis de travail." },
        { documentType: "Diplômes légalisés", comment: "Diplômes attestés ou légalisés selon les exigences du poste." },
        { documentType: "Examen médical", comment: "Examen médical exigé pour le permis de résidence." },
      ],
      etudes: [{ documentType: "Lettre d'admission", comment: "Admission d'un établissement reconnu au Qatar." }],
      visiteur: [
        { documentType: "Réservation de voyage", comment: "Billet ou réservation de vol." },
        { documentType: "Réservation d'hébergement", comment: "Hôtel ou lettre d'invitation selon le visa." },
      ],
    },
  },
  {
    countries: ["turquie", "turkiye", "turkey"], sourceKey: "turkiye",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide au moins six mois après l'entrée prévue." }, { documentType: "Photo d'identité", comment: "Photo biométrique récente." }],
    byKind: {
      etudes: [
        { documentType: "Lettre d'admission", comment: "Admission d'une université reconnue en Türkiye." },
        { documentType: "Preuve de ressources", comment: "Moyens de subsistance pour la durée des études." },
      ],
      travail: [
        { documentType: "Offre ou contrat de travail", comment: "Offre d'une entreprise en Türkiye, qui demande le permis de travail auprès de l'administration compétente." },
      ],
      visiteur: [
        { documentType: "Réservation de voyage", comment: "Billet ou réservation de vol." },
        { documentType: "Justificatif d'hébergement", comment: "Hôtel ou lettre d'invitation." },
      ],
    },
  },
  {
    countries: ["maroc", "morocco"], sourceKey: "maroc",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide pour la durée du séjour." }, { documentType: "Photo d'identité", comment: "Photo récente conforme aux exigences consulaires." }],
    byKind: {
      etudes: [
        { documentType: "Lettre d'admission", comment: "Admission ou pré-inscription d'un établissement reconnu au Maroc." },
        { documentType: "Preuve de ressources", comment: "Ressources ou prise en charge pour la durée des études." },
        { documentType: "Attestation de logement", comment: "Logement ou résidence universitaire pour les premiers mois." },
      ],
      travail: [{ documentType: "Contrat de travail visé", comment: "Contrat de travail visé par l'administration du travail marocaine, selon le poste." }],
    },
  },
  {
    countries: ["japon", "japan"], sourceKey: "japon",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide pour la durée du séjour." }, { documentType: "Photo d'identité", comment: "Photo récente aux normes du formulaire de visa japonais." }],
    byKind: {
      etudes: [
        { documentType: "Certificat d'éligibilité (COE)", comment: "Certificat d'éligibilité délivré par l'immigration japonaise, généralement demandé par l'établissement d'accueil." },
        { documentType: "Lettre d'admission", comment: "Admission d'un établissement japonais reconnu." },
        { documentType: "Preuve de ressources", comment: "Moyens financiers pour les frais de scolarité et la vie courante." },
        { documentType: "Preuve de langue", comment: "Niveau de japonais (JLPT) ou d'anglais exigé par le programme." },
      ],
      travail: [
        { documentType: "Certificat d'éligibilité (COE)", comment: "Certificat d'éligibilité demandé par l'entreprise d'accueil auprès de l'immigration japonaise avant la demande de visa." },
        { documentType: "Diplômes et attestations d'expérience", comment: "Diplômes et preuves d'expérience correspondant au statut de résidence visé." },
      ],
      visiteur: [
        { documentType: "Programme du séjour", comment: "Calendrier du séjour et réservations de voyage." },
        { documentType: "Justificatifs de ressources", comment: "Relevés bancaires et preuve de moyens pour la durée du séjour." },
      ],
    },
  },
  {
    countries: ["coree du sud", "south korea", "coree", "korea"], sourceKey: "coree du sud",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide au moins six mois après l'entrée prévue." }, { documentType: "Photo d'identité", comment: "Photo récente conforme aux exigences de la mission coréenne." }],
    byKind: {
      etudes: [
        { documentType: "Lettre d'admission", comment: "Admission d'une université ou d'un institut de langue coréen reconnu." },
        { documentType: "Certificat de solde bancaire", comment: "Attestation de fonds suffisants pour la première année d'études." },
        { documentType: "Preuve de langue", comment: "Résultat TOPIK ou preuve d'anglais selon le programme." },
      ],
      travail: [
        { documentType: "Contrat de travail", comment: "Contrat d'une entreprise coréenne ; certaines voies passent par des accords bilatéraux et un test de langue." },
        { documentType: "Numéro de confirmation d'émission du visa", comment: "Confirmation d'émission du visa obtenue par l'entreprise auprès de l'immigration coréenne, selon le statut." },
        { documentType: "Diplômes légalisés", comment: "Diplômes authentifiés selon les exigences du poste." },
      ],
      visiteur: [
        { documentType: "Réservation de voyage", comment: "Billet ou réservation de vol." },
        { documentType: "Justificatifs de ressources", comment: "Relevés bancaires récents." },
      ],
    },
  },
  {
    countries: ["malaisie", "malaysia"], sourceKey: "malaisie",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide au moins six mois après l'entrée prévue." }, { documentType: "Photo d'identité", comment: "Photo récente conforme aux exigences de la mission malaisienne." }],
    byKind: {
      etudes: [
        { documentType: "Lettre d'offre d'un établissement agréé", comment: "Offre d'un établissement d'enseignement supérieur agréé en Malaisie." },
        { documentType: "Lettre d'approbation de visa étudiant", comment: "Approbation de visa étudiant obtenue par l'établissement auprès des services d'éducation internationale." },
        { documentType: "Examen médical", comment: "Examen médical exigé pour le visa étudiant." },
      ],
      travail: [
        { documentType: "Offre d'emploi", comment: "Offre d'une entreprise en Malaisie, qui effectue la demande de permis d'emploi." },
        { documentType: "Diplômes et attestations d'expérience", comment: "Qualifications et expérience correspondant au poste." },
      ],
      visiteur: [
        { documentType: "Réservation de voyage", comment: "Billet ou réservation de vol." },
        { documentType: "Justificatif d'hébergement", comment: "Hôtel ou lettre d'invitation." },
      ],
    },
  },
  {
    countries: ["inde", "india"], sourceKey: "inde",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide au moins six mois après l'entrée prévue." }, { documentType: "Photo d'identité", comment: "Photo récente aux dimensions exigées par le portail indien." }],
    byKind: {
      etudes: [
        { documentType: "Lettre d'admission", comment: "Admission d'un établissement d'enseignement reconnu en Inde." },
        { documentType: "Preuve de ressources", comment: "Moyens financiers pour la durée des études." },
      ],
      travail: [
        { documentType: "Contrat de travail", comment: "Contrat d'une entreprise en Inde, avec la rémunération exigée pour ce type de visa." },
        { documentType: "Diplômes et attestations d'expérience", comment: "Qualifications et expérience correspondant au poste." },
      ],
      visiteur: [
        { documentType: "Éligibilité à l'e-Visa", comment: "Vérification de l'éligibilité à l'e-Visa selon la nationalité et le motif." },
        { documentType: "Réservation de voyage", comment: "Billet ou réservation de vol." },
      ],
    },
  },
  {
    countries: ["afrique du sud", "south africa"], sourceKey: "afrique du sud",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide au moins trente jours après la fin du séjour prévu et avec des pages vierges." }, { documentType: "Photo d'identité", comment: "Photo d'identité récente." }],
    byKind: {
      etudes: [
        { documentType: "Lettre d'acceptation", comment: "Acceptation d'un établissement d'enseignement reconnu en Afrique du Sud." },
        { documentType: "Assurance maladie", comment: "Couverture médicale auprès d'un assureur reconnu pour la durée du visa." },
        { documentType: "Casier judiciaire", comment: "Certificat de police du pays de résidence, selon la durée du séjour." },
        { documentType: "Preuve de ressources", comment: "Moyens financiers pour la durée des études." },
      ],
      travail: [
        { documentType: "Évaluation du diplôme", comment: "Évaluation des qualifications étrangères par l'autorité sud-africaine compétente." },
        { documentType: "Offre d'emploi ou contrat", comment: "Offre ou contrat d'une entreprise en Afrique du Sud, selon la catégorie de visa." },
        { documentType: "Casier judiciaire", comment: "Certificat de police récent." },
      ],
      visiteur: [
        { documentType: "Réservation de voyage", comment: "Billet de retour ou d'onward travel." },
        { documentType: "Justificatifs de ressources", comment: "Relevés bancaires récents." },
      ],
    },
  },
  {
    countries: ["chypre", "cyprus"], sourceKey: "chypre",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide pour la durée du séjour." }, { documentType: "Photo d'identité", comment: "Photo d'identité récente." }],
    byKind: {
      etudes: [
        { documentType: "Lettre d'admission", comment: "Admission d'un établissement reconnu à Chypre." },
        { documentType: "Preuve de ressources", comment: "Moyens financiers pour la durée des études." },
        { documentType: "Casier judiciaire", comment: "Certificat de police récent, légalisé ou apostillé." },
        { documentType: "Certificat médical", comment: "Certificat médical ou résultats d'examens demandés pour le séjour." },
      ],
      travail: [
        { documentType: "Offre d'emploi", comment: "Offre d'une entreprise à Chypre, qui effectue les démarches du permis auprès de l'administration compétente." },
        { documentType: "Diplômes et attestations d'expérience", comment: "Qualifications et expérience correspondant au poste." },
      ],
      visiteur: [
        { documentType: "Réservation de voyage", comment: "Billet ou réservation de vol." },
        { documentType: "Justificatif d'hébergement", comment: "Hôtel ou lettre d'invitation." },
      ],
    },
  },
  {
    countries: ["serbie", "serbia"], sourceKey: "serbie",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide pour la durée du séjour." }, { documentType: "Photo d'identité", comment: "Photo d'identité récente." }],
    byKind: {
      etudes: [
        { documentType: "Lettre d'admission", comment: "Admission d'un établissement reconnu en Serbie." },
        { documentType: "Preuve de ressources", comment: "Moyens financiers pour la durée des études." },
        { documentType: "Preuve de logement", comment: "Logement ou résidence universitaire pour le séjour." },
      ],
      travail: [
        { documentType: "Offre d'emploi", comment: "Offre d'une entreprise en Serbie, qui demande le permis de travail et de séjour." },
        { documentType: "Diplômes légalisés", comment: "Diplômes authentifiés selon les exigences du poste." },
      ],
      visiteur: [
        { documentType: "Réservation de voyage", comment: "Billet ou réservation de vol." },
        { documentType: "Justificatif d'hébergement", comment: "Hôtel ou lettre d'invitation." },
      ],
    },
  },
  {
    countries: ["rwanda"], sourceKey: "rwanda",
    base: [{ documentType: "Passeport valide", comment: "Passeport valide pour la durée du séjour." }, { documentType: "Photo d'identité", comment: "Photo d'identité récente." }],
    byKind: {
      etudes: [
        { documentType: "Lettre d'admission", comment: "Admission d'un établissement reconnu au Rwanda." },
        { documentType: "Preuve de ressources", comment: "Moyens financiers pour la durée des études." },
      ],
      travail: [
        { documentType: "Offre d'emploi", comment: "Offre d'une entreprise au Rwanda, qui demande le permis de travail auprès de l'administration compétente." },
        { documentType: "Diplômes et attestations d'expérience", comment: "Qualifications et expérience correspondant au poste." },
      ],
      visiteur: [
        { documentType: "Réservation de voyage", comment: "Billet ou réservation de vol." },
        { documentType: "Justificatif d'hébergement", comment: "Hôtel ou lettre d'invitation." },
      ],
    },
  },
  // Brouillons relevés le 3 décembre 2026 sur les pages officielles du catalogue des sources : les consulats publient chacun leur liste
  // (elle varie selon la mission), donc chaque ligne reste « à confirmer » tant qu'un conseiller n'a pas relu la grille dans l'écran de relecture.
  {
    countries: ["portugal"], sourceKey: "portugal",
    byKind: {
      travail: [
        { documentType: "Contrat de travail, promesse de contrat ou déclaration de l'employeur", comment: "Une de ces trois pièces atteste le lien de travail ; le consulat indique laquelle il accepte." },
        { documentType: "Certificat professionnel (profession réglementée)", comment: "Seulement si le métier est réglementé au Portugal : à confirmer auprès du consulat." },
        { documentType: "Justificatifs de moyens de subsistance", comment: "Le revenu du contrat ou de la promesse peut compter ; certains consulats demandent en plus un solde bancaire d'au moins un salaire minimum portugais." },
        { documentType: "Casier judiciaire légalisé ou apostillé", comment: "Pièce demandée selon le consulat et le pays d'origine ; la procédure de vérification du casier a changé avec la réforme des services d'immigration portugais, à confirmer." },
        { documentType: "Formulaire de visa national et lettre explicative", comment: "Formulaire du visa national de résidence pour travail salarié, avec une courte lettre sur le projet." },
        { documentType: "Traductions certifiées", comment: "Pièces rédigées ni en portugais ni en anglais à faire traduire par un traducteur certifié." },
      ],
    },
  },
  {
    countries: ["pologne", "poland"], sourceKey: "pologne",
    byKind: {
      travail: [
        { documentType: "Permis de travail polonais", comment: "Délivré par le bureau de la voïvodie à la demande de l'employeur, avant la demande de visa ; original et copie selon la mission." },
        { documentType: "Assurance médicale de voyage", comment: "Plusieurs missions exigent une couverture d'au moins 30 000 EUR pour toute la durée du visa : à confirmer auprès de la mission." },
        { documentType: "Lettre de motivation", comment: "Objet et durée du séjour, liste des pièces jointes, informations utiles." },
        { documentType: "Preuve d'immatriculation de l'employeur", comment: "Extrait du registre national des sociétés (KRS) ou équivalent, selon la liste de la mission." },
        { documentType: "Traductions en polonais ou en anglais", comment: "Les pièces doivent être présentées en polonais ou en anglais." },
      ],
    },
  },
];

/** Grilles applicables à une destination : celle du pays, puis la famille Schengen si le pays en est membre. */
export function gridsForDestination(destination: string | null | undefined): { country: CountryGrid | null; schengen: boolean } {
  const key = fold(destination);
  if (!key) return { country: null, schengen: false };
  // Mots entiers : « us » ne doit pas reconnaître « Australie » ni « Russie », « uk » pas « Dukovany ».
  const padded = ` ${key} `;
  const hasWord = (name: string) => key === name || padded.includes(` ${name} `);
  const country = COUNTRY_GRIDS.find((grid) => grid.countries.some(hasWord)) ?? null;
  const schengen = SCHENGEN_MEMBERS.some(hasWord);
  return { country, schengen };
}

const KIND_SOURCE_HINT: Partial<Record<ProcedureKind, RegExp>> = {
  etudes: /etud|student|study|studi/i,
  travail: /travail|work|employ|arbeit|emploi|job|skilled/i,
  visiteur: /visit|touris|court s[ée]jour|short.?stay|general|g[ée]n[ée]ral/i,
};

/** Cite la source officielle la plus proche de la procédure (études, travail, visite), à défaut la première enregistrée pour le pays. */
const sourceCitation = (sourceKey: string | null, kind: ProcedureKind, review?: GridReview | null): string => {
  const record = sourceKey ? (OFFICIAL_SOURCE_CATALOG as Record<string, { sources: Array<{ label: string; url: string }> }>)[sourceKey] : null;
  const hint = KIND_SOURCE_HINT[kind];
  const source = (hint ? record?.sources.find((item) => hint.test(`${item.label} ${item.url}`)) : null) ?? record?.sources[0];
  const reviewedOn = review ? formatFrDate(review.reviewedAt) : "";
  if (reviewedOn) return source?.label ? ` Source officielle : ${source.label} (relu par l'agence le ${reviewedOn}).` : ` Relu par l'agence le ${reviewedOn}.`;
  return source?.label ? ` Source officielle : ${source.label} (à confirmer avant dépôt).` : " À confirmer sur la source officielle avant dépôt.";
};

/** Pièces de la grille du pays (et de la famille Schengen) pour une procédure, avec leur source officielle. */
export function gridLinesFor(destination: string | null | undefined, procedureLabel: string | null | undefined): GridLine[] {
  const kind = resolveProcedureKind(procedureLabel);
  if (kind === "autre") return [];
  const { country, schengen } = gridsForDestination(destination);
  const lines: GridLine[] = [];
  const override = country ? overrides[gridOverrideKey(country.sourceKey, kind)] : undefined;
  const citation = sourceCitation(country?.sourceKey ?? (schengen ? fold(destination) : null), kind, override?.review);
  for (const line of override?.lines ?? country?.byKind[kind] ?? []) lines.push({ ...line, comment: `${line.comment}${citation}` });
  if (schengen) for (const line of SCHENGEN_FAMILY.byKind[kind] ?? []) lines.push({ ...line, comment: `${line.comment}${sourceCitation(fold(destination), kind)}` });
  return lines;
}

/** Pièces de base propres au pays quand il n'a pas de liste propre ailleurs (remplace le passeport / photo / domicile par défaut). */
export function gridBaseLines(destination: string | null | undefined): GridLine[] | null {
  const { country } = gridsForDestination(destination);
  return country?.base ?? null;
}
