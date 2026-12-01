/**
 * Clôture de caisse : à la fin de la journée, l'agent enregistre les espèces comptées. Si elles ne correspondent pas aux
 * espèces attendues du journal, un motif est obligatoire. Une journée clôturée ne se modifie plus (aucune réécriture) :
 * toute correction passe par une nouvelle écriture le jour même où elle est faite.
 */
export const CLOSING_NOTE_MIN = 8;
export const CLOSING_KEY_PREFIX = "cash_close:";
export const closingKey = (date: string, currency: string) => `${CLOSING_KEY_PREFIX}${date}:${currency}`;

export type CashClosing = {
  date: string;
  currency: string;
  expectedCash: number;
  counted: number;
  difference: number;
  note: string | null;
  closedBy: string;
  /** ISO 8601 */
  closedAt: string;
  receiptCount: number;
};

export type ClosingInput = { date: string; currency: string; expectedCash: number; counted: number; note?: string | null; receiptCount: number };

export function closingError(input: ClosingInput, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return "Date invalide.";
  if (input.date > today) return "On ne clôture pas une journée qui n'a pas encore eu lieu.";
  if (!Number.isFinite(input.counted) || input.counted < 0) return "Indiquez les espèces comptées en caisse.";
  const difference = Math.round(input.counted) - Math.round(input.expectedCash);
  if (difference !== 0 && (input.note ?? "").trim().length < CLOSING_NOTE_MIN) {
    return `La caisse ne correspond pas au journal (écart de ${difference > 0 ? "+" : ""}${difference} ${input.currency}) : expliquez l'écart (${CLOSING_NOTE_MIN} caractères au minimum).`;
  }
  return null;
}

export function buildClosing(input: ClosingInput, closedBy: string, now = new Date()): CashClosing {
  return {
    date: input.date,
    currency: input.currency,
    expectedCash: Math.round(input.expectedCash),
    counted: Math.round(input.counted),
    difference: Math.round(input.counted) - Math.round(input.expectedCash),
    note: input.note?.trim() ? input.note.trim().slice(0, 500) : null,
    closedBy,
    closedAt: now.toISOString(),
    receiptCount: input.receiptCount,
  };
}
