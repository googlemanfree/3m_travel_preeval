/**
 * Partenaires « assistance visa » : agences et cabinets qui CONFIENT à 3M le traitement des dossiers de leurs propres clients.
 * Calculs et règles purs, communs au serveur et à l'interface.
 *
 * Distinct du programme de parrainage (shared/partnershipProgram.ts), où le partenaire oriente un client et reçoit une commission :
 * ici le client reste celui du partenaire, 3M réalise la prestation et FACTURE le partenaire.
 *
 * Règles de fond (à ne pas contourner) :
 *  - les tarifs livrés dans le code sont des PROPOSITIONS : tant que la direction ne les a pas validés, aucune prise en charge chiffrée,
 *    aucune facture et aucun contrat chiffré ne sont possibles ;
 *  - le prix d'un dossier est figé à sa prise en charge : une nouvelle grille ne change jamais un dossier déjà accepté ;
 *  - une facture émise ne se modifie pas : elle s'annule (motif conservé) et se remplace ;
 *  - 3M ne contacte pas le client du partenaire : tous les échanges passent par le partenaire.
 */

export const VISA_SERVICES = ["file_check", "evisa", "short_stay", "study", "work", "family", "residence"] as const;
export type VisaService = (typeof VISA_SERVICES)[number];

export const VISA_SERVICE_LABELS: Record<VisaService, string> = {
  file_check: "Contrôle d'un dossier déjà constitué",
  evisa: "Assistance e-Visa",
  short_stay: "Assistance visa court séjour (tourisme, visite, affaires)",
  study: "Assistance visa études",
  work: "Assistance visa travail",
  family: "Assistance regroupement familial",
  residence: "Assistance résidence permanente",
};

export const VISA_SERVICE_HINTS: Record<VisaService, string> = {
  file_check: "Vérification des pièces, de leur cohérence et liste des corrections à apporter.",
  evisa: "Formulaire en ligne, contrôle des pièces et suivi de la demande.",
  short_stay: "Liste des pièces, formulaire, lettre explicative, contrôle et préparation du rendez-vous.",
  study: "Admission ou inscription, preuve financière, lettre de motivation, formulaire et contrôle.",
  work: "Contrat ou offre, autorisation de travail, formulaire, contrôle et suivi.",
  family: "Preuves du lien familial, ressources, logement, formulaire et contrôle.",
  residence: "Points, expérience, équivalence, langue, formulaires et suivi des étapes.",
};

// ───────────────────────────── Grille tarifaire ─────────────────────────────

export type VolumeTier = { minDossiers: number; discountBps: number };
export type VisaRateGrid = {
  prices: Record<VisaService, number>;
  /** Majoration d'un dossier urgent, en points de base (2500 = 25 %). */
  urgentBps: number;
  /** Remise selon le nombre de dossiers d'une même facture. */
  tiers: VolumeTier[];
  /** TVA en points de base (1925 = 19,25 %). null = la direction n'a pas encore choisi : rien ne peut être facturé. */
  vatBps: number | null;
  paymentTermsDays: number;
};

/** Point de départ proposé à la direction : inférieur aux honoraires publics indicatifs (/tarifs), pour laisser sa marge au partenaire. */
export const PROPOSED_RATE_GRID: VisaRateGrid = {
  prices: { file_check: 25_000, evisa: 40_000, short_stay: 100_000, study: 150_000, work: 200_000, family: 150_000, residence: 300_000 },
  urgentBps: 2500,
  tiers: [{ minDossiers: 5, discountBps: 500 }, { minDossiers: 10, discountBps: 1000 }, { minDossiers: 20, discountBps: 1500 }],
  vatBps: null,
  paymentTermsDays: 15,
};

export const RATE_LIMITS = { price: { min: 1_000, max: 5_000_000 }, urgentBps: 10_000, discountBps: 5_000, vatBps: 3_000, paymentTermsDays: { min: 0, max: 90 } } as const;

const isInt = (value: unknown, min: number, max: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

export function rateGridProblem(grid: VisaRateGrid): string | null {
  for (const service of VISA_SERVICES) {
    if (!isInt(grid.prices?.[service], RATE_LIMITS.price.min, RATE_LIMITS.price.max)) return `Tarif invalide pour « ${VISA_SERVICE_LABELS[service]} » : un montant entier entre 1 000 et 5 000 000 XAF.`;
  }
  if (!isInt(grid.urgentBps, 0, RATE_LIMITS.urgentBps)) return "La majoration d'urgence doit être comprise entre 0 et 100 %.";
  if (grid.vatBps === null) return "Choisissez le régime de TVA (0 % ou 19,25 %) avant de valider la grille.";
  if (!isInt(grid.vatBps, 0, RATE_LIMITS.vatBps)) return "Le taux de TVA doit être compris entre 0 et 30 %.";
  if (!isInt(grid.paymentTermsDays, RATE_LIMITS.paymentTermsDays.min, RATE_LIMITS.paymentTermsDays.max)) return "Le délai de paiement doit être compris entre 0 et 90 jours.";
  if (!Array.isArray(grid.tiers) || grid.tiers.length > 6) return "Six paliers de remise au plus.";
  let previous = 0;
  for (const tier of grid.tiers) {
    if (!isInt(tier.minDossiers, 2, 1000) || tier.minDossiers <= previous) return "Les paliers de remise doivent être croissants, à partir de 2 dossiers.";
    if (!isInt(tier.discountBps, 0, RATE_LIMITS.discountBps)) return "Une remise de volume ne peut pas dépasser 50 %.";
    previous = tier.minDossiers;
  }
  return null;
}

/** Tarifs particuliers négociés avec un partenaire : seuls les services renseignés remplacent la grille. */
export type VisaRateOverrides = Partial<Record<VisaService, number>>;

export function sanitizeOverrides(value: unknown): VisaRateOverrides {
  const source = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const out: VisaRateOverrides = {};
  for (const service of VISA_SERVICES) if (isInt(source[service], RATE_LIMITS.price.min, RATE_LIMITS.price.max)) out[service] = source[service] as number;
  return out;
}

export const servicePrice = (grid: VisaRateGrid, overrides: VisaRateOverrides, service: VisaService): number => overrides[service] ?? grid.prices[service];

export const share = (amount: number, bps: number): number => Math.round((amount * bps) / 10_000);

/** Prix d'un dossier à sa prise en charge (majoration d'urgence comprise). */
export function dossierPrice(grid: VisaRateGrid, overrides: VisaRateOverrides, service: VisaService, urgent: boolean): number {
  const base = servicePrice(grid, overrides, service);
  return urgent ? base + share(base, grid.urgentBps) : base;
}

export function volumeDiscountBps(tiers: VolumeTier[], dossiers: number): number {
  return tiers.reduce((best, tier) => (dossiers >= tier.minDossiers ? Math.max(best, tier.discountBps) : best), 0);
}

export const formatPercent = (bps: number): string => `${String(bps / 100).replace(".", ",")} %`;

// ───────────────────────────── Dossiers confiés ─────────────────────────────

export const VISA_DOSSIER_STATUSES = ["submitted", "needs_info", "in_progress", "delivered", "closed", "declined"] as const;
export type VisaDossierStatus = (typeof VISA_DOSSIER_STATUSES)[number];

export const VISA_DOSSIER_STATUS_LABELS: Record<VisaDossierStatus, string> = {
  submitted: "Reçu, à examiner",
  needs_info: "Complément demandé",
  in_progress: "En traitement",
  delivered: "Traité et remis",
  closed: "Clôturé",
  declined: "Non pris en charge",
};

/** Ce que l'équipe peut faire depuis chaque statut (le partenaire, lui, ne change un statut qu'en répondant à un complément). */
export const VISA_DOSSIER_TRANSITIONS: Record<VisaDossierStatus, readonly VisaDossierStatus[]> = {
  submitted: ["in_progress", "needs_info", "declined"],
  needs_info: ["in_progress", "declined"],
  in_progress: ["needs_info", "delivered"],
  delivered: ["in_progress", "closed"],
  closed: [],
  declined: [],
};

export function dossierTransitionProblem(from: VisaDossierStatus, to: VisaDossierStatus, context: { priced: boolean; invoiced: boolean; note: string; deliveredFiles: number }): string | null {
  if (!VISA_DOSSIER_TRANSITIONS[from].includes(to)) return `Un dossier « ${VISA_DOSSIER_STATUS_LABELS[from]} » ne peut pas passer à « ${VISA_DOSSIER_STATUS_LABELS[to]} ».`;
  if ((to === "needs_info" || to === "declined") && context.note.trim().length < 10) return to === "needs_info" ? "Précisez au partenaire ce qu'il doit compléter (10 caractères minimum)." : "Indiquez au partenaire pourquoi le dossier n'est pas pris en charge (10 caractères minimum).";
  if (to === "declined" && (context.priced || context.invoiced)) return "Ce dossier a déjà été pris en charge : il ne peut plus être refusé.";
  if (to === "delivered" && context.deliveredFiles === 0 && context.note.trim().length < 10) return "Joignez au moins un document au partenaire, ou expliquez le résultat dans la note.";
  return null;
}

/** Après la réponse du partenaire, le dossier reprend là où il en était : en traitement s'il était déjà pris en charge, à examiner sinon. */
export const statusAfterPartnerReply = (priced: boolean): VisaDossierStatus => (priced ? "in_progress" : "submitted");

/** Un dossier est facturable dès sa prise en charge (prix figé), une seule fois. */
export const isBillable = (dossier: { priceXaf: number | null; invoiceId: number | null; status: VisaDossierStatus }): boolean =>
  dossier.priceXaf !== null && dossier.invoiceId === null && dossier.status !== "declined";

const year = (value: Date | string) => { const y = new Date(value).getUTCFullYear(); return Number.isFinite(y) ? y : new Date().getUTCFullYear(); };
export const visaPartnerReference = (id: number, createdAt: Date | string): string => `PAV-${year(createdAt)}-${String(id).padStart(4, "0")}`;
export const visaDossierReference = (id: number, createdAt: Date | string): string => `DAV-${year(createdAt)}-${String(id).padStart(5, "0")}`;
export const invoiceNumber = (invoiceYear: number, sequence: number): string => `FAC-P-${invoiceYear}-${String(sequence).padStart(4, "0")}`;

// ───────────────────────────── Pièces ─────────────────────────────

export const VISA_DOCUMENT_TYPES = ["passport", "photo", "form", "cv", "diploma", "bank_statement", "employment", "invitation", "civil_status", "other"] as const;
export type VisaDocumentType = (typeof VISA_DOCUMENT_TYPES)[number];
export const VISA_DOCUMENT_LABELS: Record<VisaDocumentType, string> = {
  passport: "Passeport", photo: "Photo d'identité", form: "Formulaire", cv: "CV", diploma: "Diplôme ou relevé de notes", bank_statement: "Relevé bancaire ou preuve de fonds",
  employment: "Contrat ou attestation de travail", invitation: "Invitation, réservation ou admission", civil_status: "Acte d'état civil", other: "Autre pièce",
};
export const VISA_DOCUMENT_STATUS_LABELS = { received: "Reçue", accepted: "Conforme", to_fix: "À corriger" } as const;
export type VisaDocumentStatus = keyof typeof VISA_DOCUMENT_STATUS_LABELS;

/** Pièces attendues au dépôt, selon le service : un repère pour le partenaire, jamais la liste officielle d'un consulat. */
export const STARTER_DOCUMENTS: Record<VisaService, readonly VisaDocumentType[]> = {
  file_check: ["passport", "form"],
  evisa: ["passport", "photo"],
  short_stay: ["passport", "photo", "bank_statement", "employment", "invitation"],
  study: ["passport", "photo", "diploma", "bank_statement", "invitation"],
  work: ["passport", "photo", "cv", "diploma", "employment"],
  family: ["passport", "photo", "civil_status", "bank_statement"],
  residence: ["passport", "cv", "diploma", "employment", "civil_status"],
};

export function missingStarterDocuments(service: VisaService, documents: Array<{ documentType: string; status: string }>): VisaDocumentType[] {
  const usable = new Set(documents.filter((item) => item.status !== "to_fix").map((item) => item.documentType));
  return STARTER_DOCUMENTS[service].filter((type) => !usable.has(type));
}

export const VISA_UPLOAD = { maxBytes: 10 * 1024 * 1024, maxPerDossier: 40, mimeTypes: ["application/pdf", "image/jpeg", "image/png"] as const };

/** Type réel lu dans les premiers octets : l'extension et le type annoncés par le navigateur ne suffisent pas. */
export function sniffUploadMime(bytes: Uint8Array): (typeof VISA_UPLOAD.mimeTypes)[number] | null {
  const starts = (...signature: number[]) => signature.every((value, index) => bytes[index] === value);
  if (starts(0x25, 0x50, 0x44, 0x46)) return "application/pdf";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47)) return "image/png";
  return null;
}

// ───────────────────────────── Factures ─────────────────────────────

export type InvoiceLine = { kind: "dossier" | "extra"; dossierId: number | null; label: string; detail: string; amountXaf: number };
export type InvoiceTotals = { dossiers: number; servicesXaf: number; discountBps: number; discountXaf: number; extrasXaf: number; netXaf: number; vatBps: number; vatXaf: number; totalXaf: number };

/** La remise de volume ne porte que sur les dossiers : les frais avancés pour le partenaire sont refacturés tels quels. */
export function computeInvoiceTotals(lines: InvoiceLine[], grid: Pick<VisaRateGrid, "tiers"> & { vatBps: number }): InvoiceTotals {
  const services = lines.filter((line) => line.kind === "dossier");
  const servicesXaf = services.reduce((sum, line) => sum + line.amountXaf, 0);
  const extrasXaf = lines.filter((line) => line.kind === "extra").reduce((sum, line) => sum + line.amountXaf, 0);
  const discountBps = volumeDiscountBps(grid.tiers, services.length);
  const discountXaf = share(servicesXaf, discountBps);
  const netXaf = servicesXaf - discountXaf + extrasXaf;
  const vatXaf = share(netXaf, grid.vatBps);
  return { dossiers: services.length, servicesXaf, discountBps, discountXaf, extrasXaf, netXaf, vatBps: grid.vatBps, vatXaf, totalXaf: netXaf + vatXaf };
}

export const INVOICE_STATE_LABELS = { cancelled: "Annulée", paid: "Payée", partial: "Payée en partie", overdue: "En retard", due: "À régler" } as const;
export type InvoiceState = keyof typeof INVOICE_STATE_LABELS;

/** Statut de paiement toujours déduit des règlements enregistrés, jamais saisi à la main. */
export function invoiceState(invoice: { totalXaf: number; paidXaf: number; dueAt: Date | string; cancelledAt: Date | string | null }, now: Date = new Date()): InvoiceState {
  if (invoice.cancelledAt) return "cancelled";
  if (invoice.paidXaf >= invoice.totalXaf) return "paid";
  if (new Date(invoice.dueAt).getTime() < now.getTime()) return "overdue";
  return invoice.paidXaf > 0 ? "partial" : "due";
}

export const PAYMENT_METHODS = { bank_transfer: "Virement bancaire", mobile_money: "Mobile Money", cash: "Espèces à l'agence", other: "Autre" } as const;
export type InvoicePaymentMethod = keyof typeof PAYMENT_METHODS;

export const VISA_PARTNER_ROUTE = "/partenariat/dossiers";
export const VISA_PARTNER_LINK_DAYS = 180;
