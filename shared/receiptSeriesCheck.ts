import { formatReceiptNumber } from "./receiptNumber";

/**
 * Contrôle de la série des reçus d'une année : les numéros attribués doivent se suivre sans trou (1, 2, 3…).
 * Un trou = un numéro jamais attribué entre le premier et le dernier : à expliquer (reçu perdu, saisie hors système).
 * Un numéro d'un reçu annulé n'est pas un trou : il reste attribué et n'est jamais réutilisé.
 */
export type ReceiptSeriesReport = {
  year: number;
  claimed: number;
  last: number;
  missing: string[];
  status: "ok" | "gaps" | "empty";
  retired: number;
};

export function checkReceiptSeries(year: number, claimedSequences: number[], retired = 0): ReceiptSeriesReport {
  const unique = Array.from(new Set(claimedSequences.filter((n) => Number.isInteger(n) && n > 0))).sort((a, b) => a - b);
  if (unique.length === 0) return { year, claimed: 0, last: 0, missing: [], status: "empty", retired };
  const set = new Set(unique);
  const last = unique[unique.length - 1];
  const missing: string[] = [];
  for (let n = 1; n <= last && missing.length < 200; n += 1) if (!set.has(n)) missing.push(formatReceiptNumber(year, n));
  return { year, claimed: unique.length, last, missing, status: missing.length > 0 ? "gaps" : "ok", retired };
}
