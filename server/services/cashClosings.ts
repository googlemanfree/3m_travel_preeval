import { and, like } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { agencySettings } from "../../drizzle/schema";
import { CLOSING_KEY_PREFIX, buildClosing, closingError, closingKey, type CashClosing, type ClosingInput } from "../../shared/cashClosing";
import { checkReceiptSeries } from "../../shared/receiptSeriesCheck";
import type { getDb } from "../db";
import { todayLocal } from "../../shared/cashJournal";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const isDuplicate = (error: unknown) => /ER_DUP_ENTRY|Duplicate entry|duplicate key/i.test(String((error as { cause?: { message?: string; code?: string }; message?: string })?.cause?.message ?? (error as { cause?: { code?: string } })?.cause?.code ?? (error as Error)?.message ?? ""));

/** Clôture une journée pour une devise. La clé est UNIQUE : deux clôtures simultanées ou une seconde clôture sont refusées. */
export async function closeCashDay(db: Db, input: ClosingInput, closedBy: string, now = new Date()): Promise<CashClosing> {
  const problem = closingError(input, todayLocal(now));
  if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
  const closing = buildClosing(input, closedBy, now);
  try {
    await db.insert(agencySettings).values({ settingKey: closingKey(input.date, input.currency), settingValue: JSON.stringify(closing) });
  } catch (error) {
    if (isDuplicate(error)) throw new TRPCError({ code: "CONFLICT", message: "Cette journée est déjà clôturée pour cette devise : une clôture ne se modifie pas." });
    throw error;
  }
  return closing;
}

export async function readClosings(db: Db, date?: string): Promise<CashClosing[]> {
  const rows = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, `${CLOSING_KEY_PREFIX}${date ?? ""}%`)).limit(400);
  const closings: CashClosing[] = [];
  for (const row of rows) {
    try { const parsed = JSON.parse(row.value ?? "") as CashClosing; if (parsed?.date) closings.push(parsed); } catch { /* ligne illisible : ignorée */ }
  }
  return closings.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Contrôle de la série REC-<année>-<n°> : trous éventuels et nombre de reçus annulés (numéros conservés). */
export async function loadReceiptSeriesReport(db: Db, year: number) {
  const { listClaimedSequences } = await import("./receiptNumbers");
  const claimed = await listClaimedSequences(db, year);
  const retiredRows = await db.select({ key: agencySettings.settingKey }).from(agencySettings).where(and(like(agencySettings.settingKey, "receipt_no_of:%:retired:%"))).limit(5000);
  return checkReceiptSeries(year, claimed, retiredRows.length);
}
