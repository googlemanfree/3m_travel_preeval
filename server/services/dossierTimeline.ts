import { and, desc, eq, inArray, like } from "drizzle-orm";
import { applications, paymentAuditLogs } from "../../drizzle/schema";
import { clientNotifications } from "../../drizzle/caseTrackingSchema";
import { formatMoney } from "../../shared/paymentLedger";
import { nextStep, packageDelivery, sortTimeline, timelineFromAudit, type PackageDelivery, type TimelineEvent } from "../../shared/dossierTimeline";
import type { getDb } from "../db";
import { loadAgencyAgreementSignature } from "./agencyAgreementSignature";
import { loadLedgerState } from "./paymentLedger";
import type { PaymentReference } from "./paymentPackage";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

const PACKAGE_NOTIFICATION_TITLE = "Reçu et protocole d’accord envoyés";

/** Accusés de réception de plusieurs dossiers (liste « Contrats & reçus ») : trois requêtes pour toute la liste. */
export async function loadPackageDeliveries(db: Db, rows: Array<{ key: string; email: string; candidateId: number | null; signed: boolean }>, now: Date = new Date()): Promise<Map<string, PackageDelivery>> {
  const result = new Map<string, PackageDelivery>();
  if (rows.length === 0) return result;
  const emails = Array.from(new Set(rows.map((row) => row.email.trim().toLowerCase())));
  const audit = await db
    .select({ email: paymentAuditLogs.candidateEmail, action: paymentAuditLogs.action, createdAt: paymentAuditLogs.createdAt })
    .from(paymentAuditLogs)
    .where(and(inArray(paymentAuditLogs.action, ["receipt_protocol_sent", "receipt_protocol_resent", "receipt_failed"]), inArray(paymentAuditLogs.candidateEmail, emails)))
    .limit(8000);
  const sent = new Map<string, Date>();
  const failed = new Map<string, Date>();
  for (const row of audit) {
    const key = String(row.email).trim().toLowerCase();
    const date = new Date(row.createdAt as unknown as string);
    const target = row.action === "receipt_failed" ? failed : sent;
    if (!target.has(key) || date > (target.get(key) as Date)) target.set(key, date);
  }
  const candidateIds = Array.from(new Set(rows.flatMap((row) => (row.candidateId ? [row.candidateId] : []))));
  const seenIds = new Set<number>();
  if (candidateIds.length > 0) {
    const seenRows = await db
      .select({ candidateId: clientNotifications.candidateId })
      .from(clientNotifications)
      .where(and(inArray(clientNotifications.candidateId, candidateIds), eq(clientNotifications.title, PACKAGE_NOTIFICATION_TITLE), eq(clientNotifications.isRead, true)))
      .limit(5000);
    for (const row of seenRows) seenIds.add(row.candidateId);
  }
  for (const row of rows) {
    const key = row.email.trim().toLowerCase();
    result.set(row.key, packageDelivery({
      sentAt: sent.get(key)?.toISOString() ?? null,
      failedAt: failed.get(key)?.toISOString() ?? null,
      seen: row.candidateId ? seenIds.has(row.candidateId) : false,
      signed: row.signed,
    }, now));
  }
  return result;
}

/** Chronologie complète d'un dossier + prochaine étape. */
export async function loadDossierTimeline(db: Db, reference: PaymentReference): Promise<{ events: TimelineEvent[]; next: ReturnType<typeof nextStep>; delivery: PackageDelivery; dossierNumber: string }> {
  const { dossier, ledger, summary } = await loadLedgerState(db, reference);
  const audit = await db
    .select({ action: paymentAuditLogs.action, createdAt: paymentAuditLogs.createdAt, adminName: paymentAuditLogs.adminName, details: paymentAuditLogs.details, amount: paymentAuditLogs.amount })
    .from(paymentAuditLogs)
    .where(and(eq(paymentAuditLogs.paymentId, reference.id), eq(paymentAuditLogs.candidateEmail, dossier.email)))
    .orderBy(desc(paymentAuditLogs.createdAt))
    .limit(300);
  const events: TimelineEvent[] = timelineFromAudit(audit.map((row) => ({ ...row, createdAt: new Date(row.createdAt as unknown as string).toISOString() })));

  let signedAt: string | null = null;
  if (reference.source === "online") {
    const [app] = await db.select({ signed: applications.agreementSigned, signedAt: applications.agreementSignedAt, name: applications.agreementSignatureName }).from(applications).where(eq(applications.id, reference.id)).limit(1);
    if (app?.signed) signedAt = app.signedAt ? new Date(app.signedAt * 1000).toISOString() : new Date(0).toISOString();
    if (app?.signed && app.signedAt) events.push({ at: signedAt as string, label: "Protocole d'accord signé", detail: app.name ? `Signé par ${app.name}` : null, tone: "ok", kind: "protocol_signed" });
  } else {
    const record = await loadAgencyAgreementSignature(db, reference.id);
    if (record) {
      signedAt = record.signedAt;
      events.push({ at: new Date(record.signedAt).toISOString(), label: "Protocole d'accord signé", detail: record.signatureName ? `Signé par ${record.signatureName}` : null, tone: "ok", kind: "protocol_signed" });
    }
  }
  for (const entry of ledger.entries) {
    if (entry.receiptSentAt) events.push({ at: entry.receiptSentAt, label: `Reçu complémentaire n°${entry.number} envoyé`, detail: formatMoney(entry.amount, entry.currency), tone: "ok", kind: "ledger_receipt_sent" });
  }
  if (dossier.paymentConfirmed) events.push({ at: dossier.paymentDate.toISOString(), label: "Paiement initial", detail: `${formatMoney(dossier.amount, dossier.currency)} · ${dossier.paymentMethod}`, tone: "ok", kind: "initial_payment" });

  const deliveries = await loadPackageDeliveries(db, [{ key: "x", email: dossier.email, candidateId: dossier.candidateId, signed: Boolean(signedAt) }]);
  const delivery = deliveries.get("x") as PackageDelivery;
  const sentEvent = events.filter((event) => event.kind === "receipt_protocol_sent" || event.kind === "receipt_protocol_resent").sort((a, b) => b.at.localeCompare(a.at))[0];
  return {
    events: sortTimeline(events),
    next: nextStep({ paymentConfirmed: dossier.paymentConfirmed, packageSentAt: sentEvent?.at ?? null, protocolSigned: Boolean(signedAt), balance: summary.balance, delivery }),
    delivery,
    dossierNumber: dossier.dossierNumber,
  };
}
