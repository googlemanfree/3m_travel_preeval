/**
 * Relevé de paiements d'un dossier : tout ce que le client a versé, reçu par reçu, avec le total par devise.
 * Document factuel : ni solde, ni « reste à payer », ni total convenu (ceux-ci relèvent du suivi des versements et du reçu).
 */
export type StatementLine = { at: string; receiptNumber: string | null; label: string; method: string; amount: number; currency: string; reference?: string | null; /** Choix remboursable ou non, seulement s'il a été précisé (le relevé client ne dit rien sinon). */ refundPolicy?: "refundable" | "non_refundable" | "to_confirm" | null; /** Remboursement (montant négatif). */ refund?: boolean };
export type Statement = { lines: StatementLine[]; totals: Array<{ currency: string; count: number; total: number; refunded: number }> };

export function buildStatement(input: StatementLine[]): Statement {
  const lines = [...input].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const totals = new Map<string, { currency: string; count: number; total: number; refunded: number }>();
  for (const line of lines) {
    const entry = totals.get(line.currency) ?? { currency: line.currency, count: 0, total: 0, refunded: 0 };
    if (line.refund) entry.refunded += Math.abs(line.amount);
    else entry.count += 1;
    entry.total += line.amount;
    totals.set(line.currency, entry);
  }
  return { lines, totals: Array.from(totals.values()) };
}

export const statementFileName = (dossierNumber: string) => `Releve-paiements-${dossierNumber.replace(/[^A-Za-z0-9-]/g, "")}.pdf`;
