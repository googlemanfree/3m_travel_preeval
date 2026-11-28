import { and, desc, eq, gte, inArray, isNull } from "drizzle-orm";
import { applications, paymentAuditLogs, paymentReceiptApprovals, transactions } from "../../drizzle/schema";
import { reconcilePayments, summarizeAnomalies, type Anomaly, type PaidApplicationRow, type TransactionRow } from "../../shared/paymentReconciliation";
import type { getDb } from "../db";
import { loadBalancesFor } from "./paymentLedger";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Rapprochement sur les 300 derniers dossiers payés et les transactions des 90 derniers jours. Lecture seule : rien n'est modifié. */
export async function loadPaymentReconciliation(db: Db, now: Date = new Date()): Promise<{ anomalies: Anomaly[]; summary: ReturnType<typeof summarizeAnomalies>; scanned: { dossiers: number; transactions: number } }> {
  const apps = await db
    .select({
      id: applications.id, dossierNumber: applications.dossierNumber, fullName: applications.fullName, email: applications.email, paymentStatus: applications.paymentStatus,
      paymentValidatedAt: applications.paymentValidatedAt, paymentExpectedAmount: applications.paymentExpectedAmount, paymentConfirmedAmount: applications.paymentConfirmedAmount,
      paymentAmount: applications.paymentAmount, paymentCurrency: applications.paymentCurrency, visaType: applications.visaType,
    })
    .from(applications)
    .where(and(eq(applications.paymentStatus, "SUCCESS"), isNull(applications.deletedAt)))
    .orderBy(desc(applications.paymentValidatedAt))
    .limit(300);

  const numbers = apps.map((app) => app.dossierNumber);
  const emails = Array.from(new Set(apps.map((app) => app.email.trim().toLowerCase())));
  const approvals = numbers.length ? await db.select({ dossierNumber: paymentReceiptApprovals.dossierNumber }).from(paymentReceiptApprovals).where(inArray(paymentReceiptApprovals.dossierNumber, numbers)).limit(5000) : [];
  const approved = new Set(approvals.map((row) => row.dossierNumber.trim().toUpperCase()));
  const sentRows = emails.length
    ? await db.select({ email: paymentAuditLogs.candidateEmail, createdAt: paymentAuditLogs.createdAt }).from(paymentAuditLogs).where(and(inArray(paymentAuditLogs.action, ["receipt_protocol_sent", "receipt_protocol_resent"]), inArray(paymentAuditLogs.candidateEmail, emails))).limit(8000)
    : [];
  const sentAt = new Map<string, Date>();
  for (const row of sentRows) {
    const key = String(row.email).trim().toLowerCase();
    const date = new Date(row.createdAt as unknown as string);
    if (!sentAt.has(key) || date > (sentAt.get(key) as Date)) sentAt.set(key, date);
  }
  const balances = await loadBalancesFor(db, apps.map((app) => ({ source: "online" as const, id: app.id, amount: Number(app.paymentConfirmedAmount ?? app.paymentAmount ?? app.paymentExpectedAmount ?? 0), currency: app.paymentCurrency ?? "XAF" }))).catch(() => new Map());

  const rows: PaidApplicationRow[] = apps.map((app) => ({
    id: app.id, dossierNumber: app.dossierNumber, fullName: app.fullName, email: app.email, paymentStatus: app.paymentStatus,
    paymentValidatedAt: app.paymentValidatedAt ? new Date(app.paymentValidatedAt).toISOString() : null,
    paymentExpectedAmount: app.paymentExpectedAmount ?? null, paymentConfirmedAmount: app.paymentConfirmedAmount ?? null,
    receiptApproved: approved.has(app.dossierNumber.trim().toUpperCase()),
    packageSentAt: sentAt.get(app.email.trim().toLowerCase())?.toISOString() ?? null,
    ledgerStatus: balances.get(`online:${app.id}`)?.status ?? null,
  }));

  const since = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const txs = await db
    .select({ id: transactions.id, dossierNumber: transactions.dossierNumber, candidateEmail: transactions.candidateEmail, amount: transactions.amount, status: transactions.status, reference: transactions.reference })
    .from(transactions)
    .where(and(eq(transactions.status, "success"), gte(transactions.createdAt, since)))
    .orderBy(desc(transactions.createdAt))
    .limit(500);
  const txRows: TransactionRow[] = txs.map((tx) => ({ ...tx, amount: Number(tx.amount) }));

  const anomalies = reconcilePayments(rows, txRows, now);
  return { anomalies, summary: summarizeAnomalies(anomalies), scanned: { dossiers: rows.length, transactions: txRows.length } };
}
