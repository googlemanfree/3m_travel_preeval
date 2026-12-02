/**
 * Journal de caisse du jour : lit les paiements d'ouverture confirmés dans la journée et les versements enregistrés au suivi des versements.
 * Lecture seule (aucun numéro de reçu n'est attribué ici : un reçu non encore imprimé ni envoyé apparaît « à numéroter »).
 */
import { readReceiptDraft } from "./documentDrafts";
import { and, desc, eq, gte, isNull, like, lt } from "drizzle-orm";
import { agencyDossiers, agencySettings, applications, paymentAuditLogs } from "../../drizzle/schema";
import { localDayRange, type CashLine } from "../../shared/cashJournal";
import { entryReceiptKey, openingReceiptKey } from "../../shared/receiptNumber";
import type { Ledger } from "../../shared/paymentLedger";
import type { getDb } from "../db";
import { loadDossier, type PaymentReference } from "./paymentPackage";
import { findReceiptNumbers } from "./receiptNumbers";
import { readAllCancellations } from "./paymentCancellations";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const MAX_DOSSIERS = 300;

export type CashJournalData = { date: string; lines: CashLine[]; voided: Array<{ receiptNumber: string | null; fullName: string; dossier: string; amount: number; currency: string; reason: string }>; truncated: boolean };

const inRange = (iso: string, range: { from: Date; to: Date }) => { const time = new Date(iso).getTime(); return time >= range.from.getTime() && time < range.to.getTime(); };

export async function loadCashJournalLines(db: Db, date: string): Promise<CashJournalData> {
  const range = localDayRange(date);
  if (!range) throw new Error("Date invalide : utilisez AAAA-MM-JJ.");
  const lines: CashLine[] = [];
  const voided: CashJournalData["voided"] = [];
  let truncated = false;

  // 1) Frais d'ouverture confirmés dans la journée.
  const online = await db.select({ id: applications.id, validatedBy: applications.paymentValidatedBy }).from(applications)
    .where(and(eq(applications.paymentStatus, "SUCCESS"), gte(applications.paymentDate, range.from), lt(applications.paymentDate, range.to), isNull(applications.deletedAt))).limit(MAX_DOSSIERS + 1);
  const agency = await db.select({ id: agencyDossiers.id, email: agencyDossiers.email, createdBy: agencyDossiers.createdByAdmin }).from(agencyDossiers)
    .where(and(eq(agencyDossiers.initialPaymentStatus, "paid"), gte(agencyDossiers.lastStatusChangeAt, range.from), lt(agencyDossiers.lastStatusChangeAt, range.to), isNull(agencyDossiers.deletedAt))).limit(MAX_DOSSIERS + 1);
  if (online.length > MAX_DOSSIERS || agency.length > MAX_DOSSIERS) truncated = true;

  const openings: Array<{ ref: PaymentReference; agent: string }> = [
    ...online.slice(0, MAX_DOSSIERS).map((row) => ({ ref: { source: "online" as const, id: row.id }, agent: row.validatedBy || "—" })),
    ...agency.slice(0, MAX_DOSSIERS).map((row) => ({ ref: { source: "agency" as const, id: row.id }, agent: row.createdBy || "—", email: row.email })),
  ];
  const pending: Array<{ line: Omit<CashLine, "receiptNumber">; receiptKey: string; stored?: string }> = [];
  for (const item of openings) {
    try {
      const dossier = await loadDossier(db, item.ref);
      if (!dossier.paymentConfirmed) continue;
      let agent = item.agent;
      if (item.ref.source === "agency") {
        const [audit] = await db.select({ admin: paymentAuditLogs.adminEmail }).from(paymentAuditLogs).where(and(eq(paymentAuditLogs.paymentId, item.ref.id), eq(paymentAuditLogs.candidateEmail, dossier.email))).orderBy(desc(paymentAuditLogs.createdAt)).limit(1);
        if (audit?.admin) agent = audit.admin;
      }
      const openingDraft = await readReceiptDraft(db, item.ref).catch(() => null);
      pending.push({ receiptKey: openingReceiptKey(item.ref), line: { key: openingReceiptKey(item.ref), at: dossier.paymentDate.toISOString(), fullName: dossier.fullName, dossier: dossier.dossierNumber, kind: "opening", label: "Frais d'ouverture", method: dossier.paymentMethod, amount: dossier.amount, currency: dossier.currency, refundPolicy: openingDraft?.refundPolicy ?? undefined, agent } });
    } catch (error) {
      console.warn("[journal de caisse] dossier ignoré :", item.ref, error instanceof Error ? error.message : error);
    }
  }

  // 2) Versements enregistrés dans la journée (tous dossiers).
  const ledgers = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, "payment_ledger:%")).limit(5000);
  const cancellations = await readAllCancellations(db);
  const cancelledEntryIds = new Set(cancellations.filter(({ item }) => item.kind === "entry" && item.entryId).map(({ item }) => item.entryId as string));
  const dossierCache = new Map<string, Awaited<ReturnType<typeof loadDossier>> | null>();
  for (const row of ledgers) {
    const [, source, rawId] = row.key.split(":");
    const id = Number(rawId);
    if ((source !== "online" && source !== "agency") || !Number.isFinite(id)) continue;
    let ledger: Ledger;
    try { ledger = JSON.parse(row.value ?? "") as Ledger; } catch { continue; }
    const entries = (ledger.entries ?? []).filter((entry) => { const time = new Date(entry.paymentDate).getTime(); return time >= range.from.getTime() && time < range.to.getTime(); });
    if (entries.length === 0) continue;
    const ref: PaymentReference = { source, id };
    const cacheKey = `${source}:${id}`;
    if (!dossierCache.has(cacheKey)) dossierCache.set(cacheKey, await loadDossier(db, ref).catch(() => null));
    const dossier = dossierCache.get(cacheKey);
    if (!dossier) continue;
    for (const entry of entries) {
      if (entry.voidedAt) {
        if (cancelledEntryIds.has(entry.id)) continue; // tracé avec son remboursement éventuel : traité plus bas
        voided.push({ receiptNumber: entry.receiptNumber ?? null, fullName: dossier.fullName, dossier: dossier.dossierNumber, amount: entry.amount, currency: entry.currency, reason: entry.voidReason ?? "" });
        continue;
      }
      pending.push({ receiptKey: entryReceiptKey(ref, entry.id), stored: entry.receiptNumber, line: { key: entryReceiptKey(ref, entry.id), at: new Date(entry.paymentDate).toISOString(), fullName: dossier.fullName, dossier: dossier.dossierNumber, kind: entry.purpose ? "other" : "opening", label: entry.purpose?.trim() || "Versement complémentaire (frais d'ouverture)", method: entry.method, amount: entry.amount, currency: entry.currency, agent: entry.recordedBy || "—", refundPolicy: entry.refundPolicy } });
    }
  }

  // 3) Annulations : reçu annulé AVEC remboursement = compté le jour d'encaissement + ligne négative le jour du remboursement ;
  //    SANS remboursement = jamais encaissé (listé comme annulé, hors totaux).
  const extra: CashLine[] = [];
  for (const { item } of cancellations) {
    if (item.refund) {
      if (inRange(item.paidAt, range)) extra.push({ key: `cancelled:${item.id}`, at: item.paidAt, receiptNumber: item.receiptNumber, fullName: item.fullName, dossier: item.dossier, kind: item.kind === "opening" ? "opening" : "other", cancelled: true, label: `${item.label} (reçu annulé, remboursé)`, method: item.method, amount: item.amount, currency: item.currency, agent: item.cancelledBy });
      if (inRange(item.refund.at, range)) extra.push({ key: `refund:${item.id}`, at: item.refund.at, receiptNumber: item.receiptNumber, fullName: item.fullName, dossier: item.dossier, kind: "refund", label: `Remboursement — ${item.label}`, method: item.refund.method, amount: -item.refund.amount, currency: item.currency, agent: item.cancelledBy });
    } else if (inRange(item.paidAt, range) || inRange(item.cancelledAt, range)) {
      voided.push({ receiptNumber: item.receiptNumber, fullName: item.fullName, dossier: item.dossier, amount: item.amount, currency: item.currency, reason: item.reason });
    }
  }

  const numbers = await findReceiptNumbers(db, pending.filter((item) => !item.stored).map((item) => item.receiptKey));
  for (const item of pending) lines.push({ ...item.line, receiptNumber: item.stored ?? numbers.get(item.receiptKey) ?? null });
  lines.push(...extra);
  return { date, lines, voided, truncated };
}
