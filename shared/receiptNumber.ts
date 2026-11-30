/**
 * Numéro de reçu séquentiel : REC-<année>-<n°>, série continue par année (heure du Cameroun), attribuée UNE seule fois par reçu.
 * Les clés ci-dessous sont celles de la table agency_settings (colonne settingKey UNIQUE, 100 caractères au plus).
 */
export const RECEIPT_NUMBER_PATTERN = /^REC-(\d{4})-(\d{4,})$/;

export const formatReceiptNumber = (year: number, sequence: number) => `REC-${year}-${String(sequence).padStart(4, "0")}`;

export function parseReceiptNumber(value: string | null | undefined): { year: number; sequence: number } | null {
  const match = RECEIPT_NUMBER_PATTERN.exec((value ?? "").trim());
  return match ? { year: Number(match[1]), sequence: Number(match[2]) } : null;
}

/** Année civile de l'agence (UTC+1 par défaut) : un reçu émis le 31 décembre à 23 h 30 appartient à cette année-là. */
export function receiptYear(date: Date, utcOffsetMinutes = 60): number {
  return new Date(date.getTime() + utcOffsetMinutes * 60_000).getUTCFullYear();
}

export type ReceiptRef = { source: "online" | "agency"; id: number };
/** Identité d'un reçu : le reçu d'ouverture d'un dossier, ou un versement précis de ce dossier. */
export const openingReceiptKey = (ref: ReceiptRef) => `open:${ref.source}:${ref.id}`;
export const entryReceiptKey = (ref: ReceiptRef, entryId: string) => `entry:${ref.source}:${ref.id}:${entryId}`;

export const receiptMappingKey = (receiptKey: string) => `receipt_no_of:${receiptKey}`;
export const receiptClaimKey = (year: number, sequence: number) => `receipt_no:${year}:${sequence}`;
export const receiptHintKey = (year: number) => `receipt_seq:${year}`;
