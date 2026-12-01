/** Annulations de paiements et remboursements d'un dossier (agency_settings, une ligne « payment_cancel:<source>:<id> »). */
import crypto from "node:crypto";
import { TRPCError } from "@trpc/server";
import { like } from "drizzle-orm";
import { agencySettings } from "../../drizzle/schema";
import type { Cancellation } from "../../shared/paymentCancellation";
import type { getDb } from "../db";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";
import type { PaymentReference } from "./paymentPackage";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const cancellationsKey = (ref: PaymentReference) => `payment_cancel:${ref.source}:${ref.id}`;

export async function readCancellations(db: Db, ref: PaymentReference): Promise<Cancellation[]> {
  try {
    const parsed = JSON.parse((await readDraftSetting(db, cancellationsKey(ref))) ?? "{}") as { items?: Cancellation[] };
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch { return []; }
}

export async function recordCancellation(db: Db, ref: PaymentReference, input: Omit<Cancellation, "id" | "cancelledAt">, now = new Date()): Promise<Cancellation> {
  const item: Cancellation = { ...input, id: crypto.randomUUID(), cancelledAt: now.toISOString() };
  const items = [...(await readCancellations(db, ref)), item];
  await writeDraftSetting(db, cancellationsKey(ref), JSON.stringify({ items }));
  return item;
}

export async function setRefundSlipNumber(db: Db, ref: PaymentReference, cancellationId: string, number: string): Promise<void> {
  const items = (await readCancellations(db, ref)).map((item) => (item.id === cancellationId ? { ...item, refundSlipNumber: number } : item));
  await writeDraftSetting(db, cancellationsKey(ref), JSON.stringify({ items }));
}

/** Toutes les annulations de tous les dossiers (journal de caisse). Lecture seule. */
export async function readAllCancellations(db: Db): Promise<Array<{ ref: PaymentReference; item: Cancellation }>> {
  const rows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, "payment_cancel:%")).limit(5000);
  const result: Array<{ ref: PaymentReference; item: Cancellation }> = [];
  for (const row of rows) {
    const [, source, rawId] = row.key.split(":");
    const id = Number(rawId);
    if ((source !== "online" && source !== "agency") || !Number.isFinite(id)) continue;
    try {
      for (const item of ((JSON.parse(row.value ?? "{}") as { items?: Cancellation[] }).items ?? [])) result.push({ ref: { source, id }, item });
    } catch { /* ligne illisible : ignorée */ }
  }
  return result;
}

/** Reçu de remboursement A5 (format caisse) : même gabarit que le reçu A5, titre et libellés adaptés, numéro de la même série. */
export async function generateRefundSlipA5Html(db: Db, ref: PaymentReference, cancellationId: string, actor: string): Promise<{ html: string; number: string }> {
  const item = (await readCancellations(db, ref)).find((candidate) => candidate.id === cancellationId);
  if (!item || !item.refund) throw new TRPCError({ code: "NOT_FOUND", message: "Aucun remboursement enregistré pour cette annulation." });
  const { assignReceiptNumber } = await import("./receiptNumbers");
  const number = item.refundSlipNumber || await assignReceiptNumber(db, `refund:${ref.source}:${ref.id}:${item.id}`);
  if (!item.refundSlipNumber) await setRefundSlipNumber(db, ref, item.id, number);
  const { generateReceiptA5HTML } = await import("../receiptA5Service");
  const at = new Date(item.refund.at);
  const html = generateReceiptA5HTML({
    title: "Reçu de remboursement",
    amountLabel: "Montant remboursé",
    receiptNumber: number,
    date: at,
    time: at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Douala" }),
    candidateName: item.fullName,
    amount: String(item.refund.amount),
    currency: item.currency,
    paymentMethod: item.refund.method,
    paymentReference: item.refund.reference,
    agentName: actor || item.cancelledBy,
    agencyLocation: "Yaoundé — Biyem-Assi",
    description: `Remboursement du reçu ${item.receiptNumber ?? "—"} — ${item.label} — dossier ${item.dossier}. Motif : ${item.reason}`,
  });
  return { html, number };
}
