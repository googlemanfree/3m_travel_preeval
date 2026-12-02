import { buildStatement, statementFileName, type Statement, type StatementLine } from "../../shared/paymentStatement";
import { entryReceiptKey, openingReceiptKey } from "../../shared/receiptNumber";
import type { getDb } from "../db";
import { buildPaymentStatementPdf } from "../utils/paymentStatementPdf";
import { applyReceiptDraft, readReceiptDraft } from "./documentDrafts";
import { readLedger } from "./paymentLedger";
import { readCancellations } from "./paymentCancellations";
import { loadDossier, type PaymentReference } from "./paymentPackage";
import { findReceiptNumbers } from "./receiptNumbers";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Paiements d'un dossier : frais d'ouverture (si confirmés) et versements non annulés. Lecture seule. */
export async function loadPaymentStatement(db: Db, reference: PaymentReference): Promise<{ dossierNumber: string; fullName: string; destination: string | null; statement: Statement }> {
  const dossier = await loadDossier(db, reference);
  applyReceiptDraft(dossier, await readReceiptDraft(db, reference));
  const ledger = await readLedger(db, reference);
  const entries = ledger.entries.filter((entry) => !entry.voidedAt);
  const numbers = await findReceiptNumbers(db, [openingReceiptKey(reference), ...entries.filter((entry) => !entry.receiptNumber).map((entry) => entryReceiptKey(reference, entry.id))]);
  const lines: StatementLine[] = [];
  if (dossier.paymentConfirmed) {
    lines.push({ at: dossier.paymentDate.toISOString(), receiptNumber: numbers.get(openingReceiptKey(reference)) ?? null, label: "Frais d'ouverture de dossier", method: dossier.paymentMethod, amount: dossier.amount, currency: dossier.currency, reference: dossier.paymentReference, refundPolicy: dossier.refundPolicy ?? null });
  }
  for (const entry of entries) {
    lines.push({ at: new Date(entry.paymentDate).toISOString(), receiptNumber: entry.receiptNumber ?? numbers.get(entryReceiptKey(reference, entry.id)) ?? null, label: entry.purpose?.trim() || "Versement complémentaire (frais d'ouverture)", method: entry.method, amount: entry.amount, currency: entry.currency, reference: entry.reference, refundPolicy: entry.refundPolicy ?? null });
  }
  // Reçus annulés avec remboursement : le reçu reste (annulé) et le remboursement est une ligne négative. Sans remboursement : jamais encaissé, absent.
  for (const item of await readCancellations(db, reference)) {
    if (!item.refund) continue;
    lines.push({ at: item.paidAt, receiptNumber: item.receiptNumber, label: `${item.label} (reçu annulé, remboursé)`, method: item.method, amount: item.amount, currency: item.currency });
    lines.push({ at: item.refund.at, receiptNumber: item.receiptNumber, label: `Remboursement — ${item.label}`, method: item.refund.method, amount: -item.refund.amount, currency: item.currency, reference: item.refund.reference, refund: true });
  }
  return { dossierNumber: dossier.dossierNumber, fullName: dossier.fullName, destination: dossier.destination, statement: buildStatement(lines) };
}

export async function generatePaymentStatementPdf(db: Db, reference: PaymentReference): Promise<{ fileName: string; pdf: Buffer }> {
  const data = await loadPaymentStatement(db, reference);
  return { fileName: statementFileName(data.dossierNumber), pdf: await buildPaymentStatementPdf(data) };
}
