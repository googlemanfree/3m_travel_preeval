/**
 * Conventions de partenariat B2B signées en ligne : employeurs et organismes de placement (portail recruteurs),
 * établissements d'enseignement (corridor admission). Calculs et textes purs, sans base de données.
 *
 * Ce que ce module NE fait PAS (déjà couvert ailleurs, jamais dupliqué) :
 * - mandat du candidat = Protocole d'accord N°01 / N°02, signés dans l'espace client (server/routers/candidate.ts) ;
 * - apporteurs d'affaires (agences de voyage, particuliers) = protocole de partenariat (server/routers/partnership.ts).
 *
 * Règles :
 * - le texte est préparé par 3M à partir d'un modèle, relu et modifiable avant émission ; il est figé à l'émission (empreinte SHA-256) ;
 * - aucune condition financière n'est inventée : la clause est saisie par 3M, et un texte qui contient encore « [à préciser » ne peut pas être émis ;
 * - signature par lien personnel de durée limitée (nom saisi + 3 déclarations + signature manuscrite facultative), puis contresignature de 3M ;
 * - aucune coordonnée de candidat n'apparaît dans la convention.
 */

import { VISA_PROTOCOL_FINANCIAL_TERMS, buildVisaAgreementText, isVisaAgreementKind } from "./visaPartnerAgreements";

export const CONVENTION_KINDS = ["employer", "university", "visa_contract", "visa_protocol"] as const;
export type ConventionKind = (typeof CONVENTION_KINDS)[number];

export const CONVENTION_KIND_LABELS: Record<ConventionKind, string> = {
  employer: "Employeur ou organisme de placement",
  university: "Établissement d'enseignement",
  visa_contract: "Partenaire assistance visa : contrat de partenariat",
  visa_protocol: "Partenaire assistance visa : protocole d'accord",
};

export const CONVENTION_TITLES: Record<ConventionKind, string> = {
  employer: "Convention de partenariat — recrutement international",
  university: "Convention de partenariat — admission d'étudiants internationaux",
  visa_contract: "Contrat de partenariat — assistance visa",
  visa_protocol: "Protocole d'accord — assistance visa",
};

/** Comment nommer le document dans une phrase (e-mails, PDF, écran de signature). */
export const CONVENTION_NOUNS: Record<ConventionKind, { short: string; the: string; this: string; feminine: boolean }> = {
  employer: { short: "Convention de partenariat", the: "la convention", this: "cette convention", feminine: true },
  university: { short: "Convention de partenariat (admission)", the: "la convention", this: "cette convention", feminine: true },
  visa_contract: { short: "Contrat de partenariat", the: "le contrat", this: "ce contrat", feminine: false },
  visa_protocol: { short: "Protocole d'accord", the: "le protocole d'accord", this: "ce protocole d'accord", feminine: false },
};

export const CONVENTION_STATUSES = ["issued", "partner_signed", "active", "cancelled"] as const;
export type ConventionStatus = (typeof CONVENTION_STATUSES)[number];

export const CONVENTION_STATUS_LABELS: Record<ConventionStatus, string> = {
  issued: "Envoyée, en attente de signature",
  partner_signed: "Signée par le partenaire, à contresigner",
  active: "En vigueur (contresignée)",
  cancelled: "Annulée",
};

export const CONVENTION_SIGNING_VALIDITY_DAYS = 30;
export const CONVENTION_TEXT_MAX = 60_000;
export const CONVENTION_TEXT_MIN = 800;
export const CONVENTION_CANCEL_REASON_MIN = 10;
export const CONVENTION_PLACEHOLDER = "[à préciser";

export const CONVENTION_ROUTES = { sign: "/conventions/signature" } as const;

export const CONVENTION_SIGNING_DECLARATIONS = [
  "J'ai lu l'intégralité de la convention et je l'accepte sans réserve.",
  "Je suis habilité(e) à engager l'organisation que je représente.",
  "Je comprends que la convention produit ses effets à la contresignature de 3M.",
] as const;

/** Les trois déclarations, avec le bon nom de document. */
export function conventionDeclarations(kind: ConventionKind): string[] {
  const { the, feminine } = CONVENTION_NOUNS[kind];
  if (feminine) return [...CONVENTION_SIGNING_DECLARATIONS];
  return [`J'ai lu ${the} en entier et je l'accepte sans réserve.`, CONVENTION_SIGNING_DECLARATIONS[1], `Je comprends que ${the} produit ses effets à la contresignature de 3M.`];
}

export const conventionReference = (id: number, createdAt: Date | string): string => {
  const year = new Date(createdAt).getUTCFullYear();
  return `3M-CONV-${Number.isFinite(year) ? year : new Date().getUTCFullYear()}-${String(id).padStart(4, "0")}`;
};

export type ConventionProvider = {
  legalName: string;
  commercialName: string;
  legalForm: string;
  registration: string;
  registryAuthority: string;
  taxpayerId: string;
  addressLine: string;
  representativeName: string;
  representativeTitle: string;
  email: string;
};

export type ConventionParty = {
  name: string;
  country: string;
  representativeName: string;
  representativeRole: string;
  email: string;
  city?: string | null;
  legalRegistration?: string | null;
  taxId?: string | null;
};

export type ConventionTerms = {
  /** Conditions financières rédigées par 3M (jamais déduites). */
  financialTerms: string;
  termMonths: number;
  noticeDays: number;
};

const clean = (value: string | null | undefined, fallback = "") => (String(value ?? "").replace(/\s+/g, " ").trim() || fallback);
const lowerFirst = (value: string) => (value ? value.charAt(0).toLowerCase() + value.slice(1) : value);

/** Proposition de clause financière : rappelle les décisions de 3M, avec les montants laissés « à préciser » (jamais inventés). */
export function defaultFinancialTerms(kind: ConventionKind): string {
  if (kind === "visa_protocol") return VISA_PROTOCOL_FINANCIAL_TERMS;
  // Contrat d'assistance visa : la clause vient de la grille validée par la direction (voir partnerConvention.adminDraft).
  if (kind === "visa_contract") return "[à préciser : validez d'abord la grille tarifaire des partenaires assistance visa, puis régénérez le texte].";
  return kind === "employer"
    ? "L'accès à la CVthèque et aux profils présentés par 3M est gratuit pour l'organisation validée par 3M. Les honoraires de 3M ne sont dus que lorsqu'un candidat présenté par 3M est retenu par le Partenaire : [à préciser : montant forfaitaire ou pourcentage, échéance et modalités de règlement]. Aucun frais de recrutement n'est demandé aux candidats au titre de la présente convention."
    : "[à préciser : rémunération éventuelle de 3M par l'établissement (commission par étudiant effectivement inscrit, forfait, ou absence de rémunération), échéance et modalités de règlement]. Les frais de scolarité restent fixés par l'établissement et réglés directement par l'étudiant selon ses conditions.";
}

export type ConventionTextInput = {
  kind: ConventionKind;
  reference: string;
  issuedAt: Date;
  provider: ConventionProvider;
  party: ConventionParty;
  terms: ConventionTerms;
};

/** Modèle de convention. Le texte produit est une proposition : 3M le relit et peut le modifier avant de l'émettre. */
export function buildConventionText(input: ConventionTextInput): string {
  if (isVisaAgreementKind(input.kind)) return buildVisaAgreementText(input);
  const { kind, provider, party, terms } = input;
  const employer = kind === "employer";
  const date = input.issuedAt.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Douala" });
  const object = employer
    ? "La présente convention fixe les conditions dans lesquelles 3M présélectionne, vérifie et présente au Partenaire des profils de candidats à un emploi à l'international, et dans lesquelles le Partenaire examine ces profils et informe 3M de ses décisions."
    : "La présente convention fixe les conditions dans lesquelles 3M informe et oriente des candidats vers les programmes de l'établissement, les accompagne dans la constitution de leur dossier et transmet à l'établissement des dossiers de candidature complets.";
  const engagements3m = employer
    ? "3M s'engage à : présenter uniquement des profils de candidats ayant consenti au partage de leur profil ; contrôler la cohérence entre les informations déclarées par le candidat et les justificatifs déposés, sans se substituer aux vérifications propres au Partenaire ; signaler au Partenaire toute information qu'elle sait inexacte ; rester l'interlocuteur du Partenaire pour toute prise de contact avec un candidat."
    : "3M s'engage à : présenter les programmes de l'établissement à partir des informations transmises par celui-ci ; transmettre des dossiers complets au regard des pièces exigées par l'établissement ; signaler à l'établissement toute information qu'elle sait inexacte ; ne jamais présenter une admission comme acquise avant la décision de l'établissement.";
  const engagementsPartner = employer
    ? "Le Partenaire s'engage à : transmettre à 3M des informations exactes sur les postes proposés (intitulé, lieu, type de contrat, conditions de travail et de rémunération) ; examiner les profils présentés de bonne foi et sans discrimination ; passer par 3M pour toute prise de contact avec un candidat présenté par 3M ; informer 3M de ses décisions (entretien, retenu, non retenu) ; respecter le droit du travail et le droit de l'immigration applicables."
    : "L'établissement s'engage à : transmettre à 3M des informations exactes et à jour sur ses programmes, rentrées, frais de scolarité et pièces exigées ; examiner les dossiers transmis selon ses procédures habituelles ; informer 3M de ses décisions d'admission ; indiquer à 3M toute modification de ses conditions d'admission.";

  const blocks = [
    "Entre les soussignés",
    `${provider.legalName}, ${lowerFirst(provider.legalForm)}, immatriculée sous le numéro ${provider.registration}, ${provider.registryAuthority}, identifiant fiscal ${provider.taxpayerId}, dont le siège est situé à ${provider.addressLine}, exploitant l'enseigne commerciale ${provider.commercialName}, représentée par ${provider.representativeName}, ${provider.representativeTitle}, ci-après « 3M ».`,
    `Et : ${clean(party.name)}, établi(e) en/au ${clean(party.country, "[pays]")}, représenté(e) par ${clean(party.representativeName, "[représentant]")}${party.representativeRole ? `, ${clean(party.representativeRole)}` : ""}, dûment habilité(e) à cet effet, ci-après « le Partenaire ».`,
    "3M et le Partenaire sont ci-après désignés ensemble « les Parties ».",
    "Préambule",
    `3M accompagne des personnes dans leurs projets de mobilité internationale (études, travail, visas) : évaluation de leur situation, vérification et constitution de leur dossier, suivi des démarches. ${employer ? "Le Partenaire recrute, ou accompagne le recrutement, de professionnels pour des postes à l'international." : "Le Partenaire est un établissement d'enseignement qui accueille des étudiants internationaux."} Les Parties souhaitent formaliser leur collaboration. Référence : ${input.reference} — convention émise le ${date}.`,
    "Il a été convenu ce qui suit.",
    "Article 1 — Objet",
    object,
    "La convention ne crée ni société, ni mandat de représentation exclusive, ni contrat de travail entre les Parties. Elle n'est exclusive pour aucune d'elles.",
    "Article 2 — Engagements de 3M",
    engagements3m,
    "Article 3 — Engagements du Partenaire",
    engagementsPartner,
    "Article 4 — Conditions financières",
    clean(terms.financialTerms),
    "Article 5 — Protection des données personnelles et confidentialité",
    "Chaque Partie traite les données personnelles reçues conformément à la législation applicable, notamment celle du pays de la personne concernée et, le cas échéant, le règlement général européen sur la protection des données. Les données des candidats ne sont utilisées que pour l'examen de leur candidature, ne sont pas transmises à des tiers sans leur accord et sont protégées contre tout accès non autorisé. Toute violation de données est signalée à l'autre Partie sans délai, au plus tard sous soixante-douze (72) heures. Les informations non publiques échangées au titre de la convention restent confidentielles pendant sa durée et trois (3) ans après son terme.",
    "Article 6 — Éthique et conformité",
    "Les Parties respectent les lois applicables en matière de lutte contre la corruption, la fraude documentaire et la traite des personnes. Aucune Partie ne promet à un candidat un emploi, une admission, un visa ou une décision qu'elle ne maîtrise pas. Tout manquement grave autorise l'autre Partie à suspendre ou résilier la convention sans préavis, par écrit.",
    "Article 7 — Durée et résiliation",
    `La convention prend effet à la contresignature de 3M pour une durée de ${terms.termMonths} mois. Elle se renouvelle par accord écrit des Parties. Chaque Partie peut y mettre fin par écrit moyennant un préavis de ${terms.noticeDays} jours. Les engagements nés avant la fin de la convention, notamment au titre de l'article 4 pour les candidats déjà retenus ou inscrits, et l'article 5 survivent à son terme.`,
    "Article 8 — Droit applicable et différends",
    "La convention est régie par le droit camerounais et, pour les matières qu'ils couvrent, par les Actes uniformes de l'OHADA. Les Parties recherchent d'abord une solution amiable par écrit ; à défaut d'accord dans un délai de trente (30) jours, les juridictions compétentes de Yaoundé (Cameroun) connaissent du litige, sous réserve des règles impératives contraires.",
    "Article 9 — Signature électronique et dispositions générales",
    "Les Parties reconnaissent la valeur de la signature électronique apposée par lien personnel de durée limitée envoyé par 3M : elle est horodatée, rattachée à l'empreinte numérique (SHA-256) du texte signé et vaut signature manuscrite entre elles. Toute modification fait l'objet d'un avenant écrit. La convention est rédigée en langue française, qui seule fait foi.",
    "Annexe 1 — Conditions particulières",
    `Référence : ${input.reference}\nPartenaire : ${clean(party.name)} (${CONVENTION_KIND_LABELS[kind].toLowerCase()})\nReprésentant : ${clean(party.representativeName, "[représentant]")}${party.representativeRole ? `, ${clean(party.representativeRole)}` : ""}\nContact : ${clean(party.email)}\nDurée : ${terms.termMonths} mois à compter de la contresignature de 3M\nPréavis de résiliation : ${terms.noticeDays} jours\nContact 3M : ${provider.email}`,
  ];
  return blocks.join("\n\n");
}

export type ConventionIssueInput = { text: string; contactEmail: string; contactName: string; partyName: string; termMonths: number; noticeDays: number };

/** Contrôle avant émission. Renvoie un message clair, ou null si la convention peut être envoyée. */
export function conventionIssueProblem(input: ConventionIssueInput): string | null {
  const text = input.text.trim();
  if (text.length < CONVENTION_TEXT_MIN) return "Le texte de la convention est trop court.";
  if (text.length > CONVENTION_TEXT_MAX) return "Le texte de la convention est trop long.";
  if (text.toLowerCase().includes(CONVENTION_PLACEHOLDER)) return "Le texte contient encore une mention « [à préciser » : complétez les conditions (notamment financières) avant d'envoyer.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.contactEmail.trim())) return "L'adresse e-mail du signataire est invalide.";
  if (input.contactName.trim().length < 3) return "Indiquez le nom du signataire.";
  if (input.partyName.trim().length < 2) return "Indiquez le nom de l'organisation.";
  if (!Number.isInteger(input.termMonths) || input.termMonths < 1 || input.termMonths > 60) return "La durée doit être comprise entre 1 et 60 mois.";
  if (!Number.isInteger(input.noticeDays) || input.noticeDays < 0 || input.noticeDays > 180) return "Le préavis doit être compris entre 0 et 180 jours.";
  return null;
}

export type ConventionSigningState = "ready" | "signed" | "expired" | "unavailable";

export function conventionSigningState(row: { status: string; signTokenExpiresAt: Date | string | null }, now: Date = new Date()): ConventionSigningState {
  if (row.status === "partner_signed" || row.status === "active") return "signed";
  if (row.status !== "issued") return "unavailable";
  if (!row.signTokenExpiresAt || new Date(row.signTokenExpiresAt).getTime() < now.getTime()) return "expired";
  return "ready";
}
