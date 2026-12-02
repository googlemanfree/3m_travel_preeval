/**
 * Deux contrôles sur les versements enregistrés, pour « À faire aujourd'hui » :
 *  - remboursabilité encore « à préciser » (le reçu ne dit rien à ce sujet) ;
 *  - reçu non envoyé au client plus de 24 h après la saisie du versement.
 * Les versements annulés sont ignorés. Rien n'est envoyé ni modifié automatiquement : l'équipe agit depuis la fiche du dossier.
 */
import { refundPolicyOf, type LedgerEntry } from "./paymentLedger";

export const UNSENT_AFTER_HOURS = 24;

export type LedgerFollowUpRow = {
  ref: string;
  fullName: string;
  entry: Pick<LedgerEntry, "id" | "number" | "amount" | "currency" | "purpose" | "voidedAt" | "refundPolicy" | "receiptSentAt" | "recordedAt" | "receiptNumber">;
};

export function needsRefundChoice(entry: LedgerFollowUpRow["entry"]): boolean {
  return !entry.voidedAt && refundPolicyOf(entry) === "to_confirm";
}

export function receiptUnsent(entry: LedgerFollowUpRow["entry"], now = new Date(), hours = UNSENT_AFTER_HOURS): boolean {
  if (entry.voidedAt || entry.receiptSentAt) return false;
  const recorded = new Date(entry.recordedAt).getTime();
  return Number.isFinite(recorded) && now.getTime() - recorded >= hours * 3_600_000;
}

export function describeEntry(row: LedgerFollowUpRow): string {
  const amount = `${Math.round(row.entry.amount).toLocaleString("fr-FR").replace(/[  ]/g, " ")} ${row.entry.currency}`;
  const what = row.entry.purpose?.trim() || "complément des frais d'ouverture";
  return `n°${row.entry.number}${row.entry.receiptNumber ? ` (${row.entry.receiptNumber})` : ""} · ${amount} · ${what}`;
}
