/**
 * Rapprochement des paiements : repère les écarts entre ce qui est payé, validé, reçu, envoyé et numéroté.
 * Calculs purs : le service charge les lignes, ce module les confronte.
 */

import { isProvisionalReference } from "./accountKeys";

export type PaidApplicationRow = {
  id: number;
  dossierNumber: string;
  fullName: string;
  email: string;
  paymentStatus: string | null;
  paymentValidatedAt: string | null;
  paymentExpectedAmount: number | null;
  paymentConfirmedAmount: number | null;
  receiptApproved: boolean;
  packageSentAt: string | null;
  /** Solde d'avance : « overpaid » signale un trop-perçu. */
  ledgerStatus?: string | null;
};

export type TransactionRow = { id: number; dossierNumber: string | null; candidateEmail: string | null; amount: number; status: string; reference: string | null };

export type AnomalyKind =
  | "transaction_without_payment"
  | "paid_not_sent"
  | "provisional_reference"
  | "paid_without_validation"
  | "paid_without_receipt"
  | "ledger_overpaid"
  | "amount_differs";

export type Anomaly = { kind: AnomalyKind; severity: "high" | "medium" | "low"; message: string; dossierNumber: string; fullName: string; source: "online" | "transaction"; id: number };

const HOUR = 60 * 60 * 1000;
/** Délai de grâce avant de signaler un paiement validé mais pas encore envoyé : l'envoi automatique suit la validation. */
export const SEND_GRACE_HOURS = 1;
const SEVERITY_RANK = { high: 0, medium: 1, low: 2 } as const;

export function reconcilePayments(apps: PaidApplicationRow[], transactions: TransactionRow[], now: Date = new Date()): Anomaly[] {
  const anomalies: Anomaly[] = [];
  const paid = apps.filter((app) => app.paymentStatus === "SUCCESS");
  for (const app of paid) {
    const base = { dossierNumber: app.dossierNumber, fullName: app.fullName, source: "online" as const, id: app.id };
    if (isProvisionalReference(app.dossierNumber)) {
      anomalies.push({ ...base, kind: "provisional_reference", severity: "high", message: "Payé, mais le dossier porte encore une référence provisoire (COMPTE/EVAL) : le numéro 3M- n'a pas été attribué." });
    }
    if (!app.paymentValidatedAt) {
      anomalies.push({ ...base, kind: "paid_without_validation", severity: "medium", message: "Paiement enregistré mais pas validé par l'administration." });
    } else {
      const validatedAgo = now.getTime() - new Date(app.paymentValidatedAt).getTime();
      if (!app.packageSentAt && validatedAgo > SEND_GRACE_HOURS * HOUR) {
        anomalies.push({ ...base, kind: "paid_not_sent", severity: "high", message: "Paiement validé depuis plus d'une heure, mais le reçu et le protocole n'ont pas été envoyés." });
      }
      if (!app.receiptApproved) {
        anomalies.push({ ...base, kind: "paid_without_receipt", severity: "medium", message: "Paiement validé, mais le reçu n'est pas approuvé par un administrateur." });
      }
    }
    if (app.paymentConfirmedAmount != null && app.paymentExpectedAmount != null && app.paymentConfirmedAmount !== app.paymentExpectedAmount) {
      anomalies.push({ ...base, kind: "amount_differs", severity: "low", message: `Montant confirmé (${app.paymentConfirmedAmount.toLocaleString("fr-FR")}) différent du montant attendu (${app.paymentExpectedAmount.toLocaleString("fr-FR")}) : vérifier le motif au journal.` });
    }
    if (app.ledgerStatus === "overpaid") {
      anomalies.push({ ...base, kind: "ledger_overpaid", severity: "medium", message: "Le total versé dépasse le total convenu : trop-perçu à régulariser." });
    }
  }
  // Transaction réussie sans dossier payé correspondant (par numéro de dossier ou par e-mail).
  const paidNumbers = new Set(paid.map((app) => app.dossierNumber.trim().toUpperCase()));
  const paidEmails = new Set(paid.map((app) => app.email.trim().toLowerCase()));
  for (const tx of transactions) {
    if (tx.status !== "success") continue;
    const number = (tx.dossierNumber ?? "").trim().toUpperCase();
    const email = (tx.candidateEmail ?? "").trim().toLowerCase();
    if ((number && paidNumbers.has(number)) || (email && paidEmails.has(email))) continue;
    anomalies.push({
      kind: "transaction_without_payment", severity: "high", source: "transaction", id: tx.id, dossierNumber: tx.dossierNumber ?? "—", fullName: email || "—",
      message: `Transaction réussie de ${Math.round(tx.amount).toLocaleString("fr-FR")}${tx.reference ? ` (réf. ${tx.reference})` : ""} sans dossier payé correspondant : vérifier que le paiement est bien rattaché.`,
    });
  }
  return anomalies.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.dossierNumber.localeCompare(b.dossierNumber));
}

export function summarizeAnomalies(anomalies: Anomaly[]): { total: number; high: number; medium: number; low: number } {
  return { total: anomalies.length, high: anomalies.filter((a) => a.severity === "high").length, medium: anomalies.filter((a) => a.severity === "medium").length, low: anomalies.filter((a) => a.severity === "low").length };
}
