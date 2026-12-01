/**
 * Annulation d'un paiement (frais d'ouverture ou versement) et remboursement éventuel.
 * Règle de caisse : si de l'argent a été restitué, le reçu annulé reste compté le jour où l'argent est entré, et le remboursement
 * est une ligne négative le jour où il est sorti (même jour : zéro). Sans remboursement, le paiement est considéré comme n'ayant
 * jamais été encaissé (saisie erronée) : il sort des totaux mais reste visible, annulé, avec son motif.
 */
export const CANCEL_REASON_MIN = 8;

export type Refund = { amount: number; method: string; reference: string | null; /** ISO 8601 */ at: string };

export type Cancellation = {
  id: string;
  kind: "opening" | "entry";
  /** Pour kind « entry » : l'identifiant du versement annulé. */
  entryId?: string;
  receiptNumber: string | null;
  fullName: string;
  dossier: string;
  label: string;
  amount: number;
  currency: string;
  method: string;
  /** Date d'encaissement du paiement annulé (ISO 8601). */
  paidAt: string;
  reason: string;
  cancelledBy: string;
  cancelledAt: string;
  refund: Refund | null;
  /** Numéro du reçu de remboursement (attribué à la première impression). */
  refundSlipNumber?: string | null;
};

export type RefundInput = { amount: number; method: string; reference?: string | null };

export function cancellationError(reason: string, refund: RefundInput | null | undefined, paidAmount: number, minReason = CANCEL_REASON_MIN): string | null {
  if (reason.trim().length < minReason) return `Indiquez le motif de l'annulation (${minReason} caractères au minimum).`;
  if (!refund) return null;
  if (!Number.isFinite(refund.amount) || refund.amount <= 0) return "Le montant remboursé doit être supérieur à zéro.";
  if (Math.round(refund.amount) > Math.round(paidAmount)) return "Le montant remboursé ne peut pas dépasser le montant payé.";
  if (!refund.method.trim()) return "Indiquez comment l'argent a été restitué (espèces, Mobile Money…).";
  return null;
}

export const refundSentence = (refund: Refund, currency: string) => `Remboursé : ${Math.round(refund.amount).toLocaleString("fr-FR").replace(/[  ]/g, " ")} ${currency} (${refund.method}) le ${new Date(refund.at).toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" })}.`;
