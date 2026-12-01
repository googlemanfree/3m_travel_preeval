/**
 * Historique des changements de la commission agence sur les vols : qui, quand, ancien et nouveau taux.
 * Gardé dans « agency_settings » (clé flight_commission_history), les plus récents en premier, 100 entrées au plus.
 */
export const COMMISSION_HISTORY_KEY = "flight_commission_history";
export const COMMISSION_HISTORY_MAX = 100;

export interface CommissionChange {
  at: string;
  by: string;
  /** null = aucune commission n'était enregistrée avant ce changement. */
  from: number | null;
  to: number;
}

export function appendCommissionChange(history: CommissionChange[], change: CommissionChange, max = COMMISSION_HISTORY_MAX): CommissionChange[] {
  return [change, ...history].slice(0, max);
}

export function parseCommissionHistory(raw: string | null | undefined): CommissionChange[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is CommissionChange => entry && typeof entry.at === "string" && typeof entry.by === "string" && typeof entry.to === "number" && (entry.from === null || typeof entry.from === "number"));
  } catch {
    return [];
  }
}

export function describeCommissionChange(change: CommissionChange): string {
  const before = change.from === null ? "aucune commission enregistrée" : `${change.from} %`;
  return `${change.by} : ${before} → ${change.to} %`;
}
